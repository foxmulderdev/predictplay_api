import type { CalendarLinksDto } from './dto/fixture-sync.dto.js';
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { createHash } from 'node:crypto';
import { Model, Types } from 'mongoose';
import { MatchOutcome } from '../common/match-outcome.js';
import { Match, MatchStatus } from '../matches/schemas/match.schema.js';
import { Round, RoundStatus } from '../rounds/schemas/round.schema.js';
import { SeasonTeam } from '../seasons/schemas/season-team.schema.js';
import { SeasonsService } from '../seasons/seasons.service.js';
import { Team } from '../teams/schemas/team.schema.js';
import { FootballSyncService } from './football-sync.service.js';
import { GoalApiService } from './goal-api.service.js';

const normalize = (name: string) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]/g, '');

const aliases: Record<string, string[]> = {
  clubamerica: ['america'], clubleon: ['leon'], clubtijuana: ['tijuana'],
  guadalajarachivas: ['guadalajara', 'chivas'], unampumas: ['pumas', 'pumasunam'],
  atlsanluis: ['atleticodesanluis', 'atleticosanluis'], juarez: ['fcjuarez'],
  tigresuanl: ['tigres'], santoslaguna: ['santos'],
};

@Injectable()
export class SeasonCalendarService {
  constructor(
    private readonly seasons: SeasonsService,
    private readonly goal: GoalApiService,
    private readonly sync: FootballSyncService,
    @InjectModel(Team.name) private readonly teams: Model<Team>,
    @InjectModel(SeasonTeam.name) private readonly memberships: Model<SeasonTeam>,
    @InjectModel(Round.name) private readonly rounds: Model<Round>,
    @InjectModel(Match.name) private readonly matches: Model<Match>,
  ) {}

  async linkTeams(id: string, dto: CalendarLinksDto) {
    const season = await this.seasons.requireOne(id);
    if (!season.goalApi) throw new BadRequestException('La temporada no tiene un calendario vinculado.');
    const rows = await this.goal.seasonFixtures(season.goalApi);
    const plan = await this.preview(id, rows);
    const updates = dto.links.map(link => {
      const provider = plan.unresolved.find(team => team.externalId === link.externalId);
      if (!provider || !plan.options.some(team => team.id === link.teamId)) {
        throw new ConflictException('La vinculación ya no está disponible. Actualiza el calendario.');
      }
      return { ...link, name: provider.name };
    });
    try {
      await this.teams.db.transaction(async session => {
        for (const update of updates) {
          const result = await this.teams.updateOne({
            _id: update.teamId, leagueId: season.leagueId, goalApiTeamId: null,
          }, { $set: { goalApiTeamId: update.externalId, goalApiName: update.name } }, { session });
          if (!result.modifiedCount) throw new ConflictException('El equipo ya está vinculado. Actualiza el calendario.');
        }
      });
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 11000) {
        throw new ConflictException('El equipo externo ya está vinculado. Actualiza el calendario.');
      }
      throw error;
    }
    return this.preview(id, rows);
  }

  async preview(id: string, cachedRows?: Awaited<ReturnType<GoalApiService['seasonFixtures']>>) {
    const season = await this.seasons.requireOne(id);
    if (!season.goalApi) throw new BadRequestException('La temporada no tiene un calendario vinculado.');
    const seasonId = season._id;
    const [rows, teams, rounds, memberships] = await Promise.all([
      cachedRows ?? this.goal.seasonFixtures(season.goalApi),
      this.teams.find({ leagueId: season.leagueId }).select('name shortName goalApiName goalApiTeamId').lean().exec(),
      this.rounds.find({ seasonId }).select('number').lean().exec(),
      this.memberships.find({ seasonId }).select('teamId').lean().exec(),
    ]);
    const existing = await this.matches.find({ $or: [
      { seasonId }, { goalApiFixtureId: { $in: rows.map(row => row.fixture.id) } },
    ] }).select('goalApiFixtureId roundId homeTeamId awayTeamId').lean().exec();
    const linked = new Set(memberships.map(m => String(m.teamId)));
    const additions = new Map<string, string>();
    const byNumber = new Map(rounds.map(r => [r.number, String(r._id)]));
    const teamFor = (name: string | null, externalId?: string) => {
      const saved = externalId && teams.find(t => t.goalApiTeamId === externalId);
      if (saved) return saved;
      const eligible = teams.filter(t => !externalId || !t.goalApiTeamId);
      if (!name) return;
      const key = normalize(name);
      const names = [key, ...(Object.hasOwn(aliases, key) ? aliases[key] : [])];
      const direct = eligible.filter(t => t.goalApiName && normalize(t.goalApiName) === key);
      const candidates = direct.length ? direct : eligible.filter(t =>
        [t.name, t.shortName].some(n => n && names.includes(normalize(n))));
      return candidates.length === 1 ? candidates[0] : undefined;
    };
    const providers = new Map<string, { name: string; count: number; team?: typeof teams[number] }>();
    const register = (externalId: string | undefined, name: string | null) => {
      if (!externalId) return;
      const known = providers.get(externalId);
      if (known) { known.count++; return; }
      providers.set(externalId, { name: name || externalId, count: 1, team: teamFor(name, externalId) });
    };
    for (const { fixture } of rows) {
      register(fixture.homeTeamId, fixture.homeTeamName);
      register(fixture.awayTeamId, fixture.awayTeamName);
    }
    // Two different provider IDs must never silently resolve to the same local team.
    const claimed = new Set<string>();
    const ambiguous = new Set<string>();
    for (const { team } of providers.values()) {
      if (!team) continue;
      const key = String(team._id);
      if (claimed.has(key)) ambiguous.add(key);
      claimed.add(key);
    }
    const unresolved: { externalId: string; name: string; count: number }[] = [];
    for (const [externalId, provider] of providers) {
      if (provider.team && !ambiguous.has(String(provider.team._id))) continue;
      provider.team = undefined;
      unresolved.push({ externalId, name: provider.name, count: provider.count });
    }
    const options = teams.filter(t => !t.goalApiTeamId &&
      (!claimed.has(String(t._id)) || ambiguous.has(String(t._id))))
      .map(t => ({ id: String(t._id), name: t.name })).sort((a, b) => a.name.localeCompare(b.name, 'es'));
    const pairs = new Set<string>();
    const fixtures = rows.sort((a, b) => a.number - b.number ||
      a.fixture.kickoffAt!.getTime() - b.fixture.kickoffAt!.getTime() || a.fixture.id.localeCompare(b.fixture.id))
      .map(({ fixture, number }) => {
        const home = fixture.homeTeamId ? providers.get(fixture.homeTeamId)?.team : teamFor(fixture.homeTeamName);
        const away = fixture.awayTeamId ? providers.get(fixture.awayTeamId)?.team : teamFor(fixture.awayTeamName);
        const roundId = byNumber.get(number);
        const pair = [number, home?._id, away?._id].join(':');
        const samePair = existing.find(m => String(m.roundId) === roundId &&
          m.homeTeamId.equals(home?._id ?? '') && m.awayTeamId.equals(away?._id ?? ''));
        const byId = existing.find(m => m.goalApiFixtureId === fixture.id);
        const state = this.sync.providerState(fixture);
        let issue = '';
        let exists = false;
        if (byId && byId !== samePair) issue = 'Partido vinculado a otro cruce o jornada';
        else if (!home || !away) {
          const missing = [!home && fixture.homeTeamName, !away && fixture.awayTeamName].filter(Boolean);
          issue = 'Sin vincular: ' + (missing.join(', ') || 'equipo desconocido');
        } else if (home._id.equals(away._id)) issue = 'Local y visitante coinciden';
        else if (samePair) {
          if (samePair.goalApiFixtureId && !byId) issue = 'Cruce con otro identificador';
          else exists = true;
        } else if (pairs.has(pair)) issue = 'Cruce repetido';
        else {
          pairs.add(pair);
          for (const team of [home, away]) {
            if (!linked.has(String(team._id))) additions.set(String(team._id), team.name);
          }
        }
        const status = state?.status ?? (/^(POSTPONED|PST)$/i.test(fixture.status)
          ? MatchStatus.Postponed : MatchStatus.Scheduled);
        return {
          number, roundId, exists, manual: exists && !byId, issue, home: fixture.homeTeamName, away: fixture.awayTeamName,
          homeTeamId: home?._id.toString(), awayTeamId: away?._id.toString(),
          kickoffAt: fixture.kickoffAt!.toISOString(), goalApiFixtureId: fixture.id,
          goalApiStatus: fixture.status, status, homeScore: state?.homeScore, awayScore: state?.awayScore,
        };
      });
    const calendar = [...new Set(fixtures.map(f => f.number))].map(number => {
      const matches = fixtures.filter(f => f.number === number);
      return { number, roundId: byNumber.get(number), fixtures: matches, hasIssues: matches.some(f => f.issue) };
    });
    const teamsToAdd = [...additions].map(([teamId, name]) => ({ teamId, name }));
    const version = createHash('sha256').update(JSON.stringify([id, calendar, teamsToAdd])).digest('hex');
    return {
      version, calendar, teamsToAdd, unresolved, options, total: fixtures.length,
      pending: fixtures.filter(f => !f.exists && !f.issue).length,
      conflicts: fixtures.filter(f => f.issue).length,
    };
  }

  async importCalendar(id: string, version: string) {
    const plan = await this.preview(id);
    if (plan.version !== version) throw new ConflictException('El calendario cambió. Actualiza la vista previa.');
    if (plan.conflicts || !plan.pending) throw new BadRequestException('Revisa la vista previa antes de importar.');
    const seasonId = new Types.ObjectId(id);
    return this.matches.db.transaction(async session => {
      if (plan.teamsToAdd.length) {
        await this.memberships.insertMany(plan.teamsToAdd.map(t => ({ seasonId, teamId: t.teamId })), { session });
      }
      const newRounds = plan.calendar.filter(r => !r.roundId);
      const created = newRounds.length ? await this.rounds.insertMany(newRounds.map(r => ({
        seasonId, number: r.number, name: 'Jornada ' + r.number,
        startDate: new Date(r.fixtures[0].kickoffAt),
        endDate: new Date(r.fixtures[r.fixtures.length - 1].kickoffAt),
        status: r.fixtures.every(f => f.status === MatchStatus.Finished) ? RoundStatus.Finished :
          r.fixtures.some(f => f.status === MatchStatus.InProgress) ? RoundStatus.Active : RoundStatus.Scheduled,
      })), { session }) : [];
      const documents = plan.calendar.flatMap(r => {
        const roundId = r.roundId ?? created.find(c => c.number === r.number)?._id;
        return r.fixtures.filter(f => !f.exists).map(f => ({
          seasonId, roundId, homeTeamId: f.homeTeamId, awayTeamId: f.awayTeamId, kickoffAt: new Date(f.kickoffAt),
          goalApiFixtureId: f.goalApiFixtureId, goalApiStatus: f.goalApiStatus, goalApiLastSyncAt: new Date(),
          status: f.status, homeScore: f.homeScore, awayScore: f.awayScore,
          result: f.status !== MatchStatus.Finished ? undefined : f.homeScore === f.awayScore
            ? MatchOutcome.Draw : f.homeScore! > f.awayScore! ? MatchOutcome.Home : MatchOutcome.Away,
        }));
      });
      await this.matches.insertMany(documents, { session });
      return { rounds: created.length, matches: documents.length, teams: plan.teamsToAdd.length };
    });
  }
}
