import { BadRequestException, forwardRef, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { randomUUID } from 'node:crypto';
import { Model } from 'mongoose';
import { Match, MatchStatus } from '../matches/schemas/match.schema.js';
import { MatchesService } from '../matches/matches.service.js';
import { Team } from '../teams/schemas/team.schema.js';
import { Season } from '../seasons/schemas/season.schema.js';
import { GoalApiService, type GoalFixture } from './goal-api.service.js';
import { FootballSyncState } from './schemas/football-sync-state.schema.js';
import { PoolPlayoffService } from '../pools/pool-playoff.service.js';
import { RoundsService } from '../rounds/rounds.service.js';
import { SeasonsService } from '../seasons/seasons.service.js';
import { MatchOutcome } from '../common/match-outcome.js';
import { toObjectId } from '../common/catalog.utils.js';
import { ImportRoundFixturesDto } from './dto/fixture-sync.dto.js';

type TeamMismatchDetail = {
  matchId: string;
  homeTeamId: string;
  homeTeamName: string | null;
  homeGoalApiName: string | null;
  awayTeamId: string;
  awayTeamName: string | null;
  awayGoalApiName: string | null;
  reversedFixtureCandidates: Array<{ homeTeamName: string; awayTeamName: string; kickoffAt: string | null }>;
};

type KickoffMismatchDetail = {
  matchId: string;
  homeTeamName: string | null;
  awayTeamName: string | null;
  localKickoffAt: string;
  providerKickoffAt: string[];
};

@Injectable()
export class FootballSyncService {
  private readonly logger = new Logger(FootballSyncService.name);
  private readonly stateId = 'goal-api-liga-mx';

  constructor(
    private readonly config: ConfigService,
    private readonly goal: GoalApiService,
    private readonly matches: MatchesService,
    private readonly roundsService: RoundsService,
    private readonly seasonsService: SeasonsService,
    @InjectModel(Match.name) private readonly matchModel: Model<Match>,
    @InjectModel(Team.name) private readonly teams: Model<Team>,
    @InjectModel(Season.name) private readonly seasons: Model<Season>,
    @InjectModel(FootballSyncState.name) private readonly states: Model<FootballSyncState>,
    @Inject(forwardRef(() => PoolPlayoffService))
    private readonly poolPlayoffService: PoolPlayoffService,
  ) {}

  seasonSuggestions() {
    return this.goal.ligaMxSeasons();
  }

  async run() {
    const syncEnabled = this.config.get<string>('FOOTBALL_SYNC_ENABLED') === 'true';
    const linkMode = this.config.get<string>('FOOTBALL_LINK_MODE') ?? 'dry-run';
    if (!syncEnabled && linkMode === 'off') return { enabled: false, skipped: true, reason: 'disabled' };
    if (this.config.get<string>('FOOTBALL_SYNC_PROVIDER') !== 'goal-api') return { enabled: true, skipped: true, reason: 'provider_not_configured' };
    const leagueId = this.config.get<string>('GOAL_API_LEAGUE_ID')?.trim();
    if (!leagueId) return { enabled: true, skipped: true, reason: 'league_not_configured' };

    const owner = randomUUID();
    const now = new Date();
    const acquired = await this.acquire(owner, now);
    if (!acquired) return { enabled: true, skipped: true, reason: 'already_running' };

    const summary = {
      enabled: true, skipped: false, queried: 0, updated: 0, finalized: 0, ignored: 0, errors: 0,
      totalMatches: 0, linkedMatches: 0, eligibleMatches: 0, linkedExcludedByStatus: 0,
      providerFixtures: 0, providerMatchedFixtures: 0, unsupportedProviderStatuses: 0, finalWithoutScore: 0,
      providerStatusCounts: {} as Record<string, number>,
      finalScoreShapes: [] as string[],
      totalUnlinked: 0, providerFixtureRows: 0, fixturesQueried: 0, linked: 0, ambiguous: 0, unmatched: 0, linkErrors: 0,
      missingLocalData: 0, teamMismatch: 0, seasonMismatch: 0, kickoffOutsideTolerance: 0, fixtureDataIncomplete: 0,
      unmatchedLocalTeams: [] as string[], providerTeams: [] as string[],
      teamMismatchDetails: [] as TeamMismatchDetail[], kickoffMismatchDetails: [] as KickoffMismatchDetail[],
    };
    try {
      const linkedFilter = { goalApiFixtureId: { $exists: true, $ne: '' } };
      const eligibleFilter = {
        ...linkedFilter,
        status: { $in: [MatchStatus.Scheduled, MatchStatus.InProgress] },
      };
      const [totalMatches, linkedMatches, relevant] = await Promise.all([
        this.matchModel.countDocuments(),
        this.matchModel.countDocuments(linkedFilter),
        this.matchModel.find(eligibleFilter).select('_id goalApiFixtureId').lean().exec(),
      ]);
      summary.totalMatches = totalMatches;
      summary.linkedMatches = linkedMatches;
      summary.eligibleMatches = relevant.length;
      summary.linkedExcludedByStatus = linkedMatches - relevant.length;
      if (!totalMatches) return { ...summary, skipped: true, reason: 'no_matches' };
      Object.assign(summary, await this.linkPending(leagueId));
      if (summary.totalUnlinked > 0 && summary.fixturesQueried === 0) {
        return {
          ...summary,
          skipped: true,
          reason: summary.providerFixtureRows === 0 ? 'provider_no_fixtures' : 'provider_response_unusable',
        };
      }
      if (!linkedMatches) {
        if (linkMode !== 'apply') return { ...summary, skipped: true, reason: 'link_dry_run' };
        return { ...summary, skipped: false, reason: 'links_applied' };
      }
      if (!syncEnabled) return { ...summary, skipped: true, reason: 'sync_disabled' };
      const playoffsSynced = await this.poolPlayoffService.syncAllActivePlayoffs();
      if (!relevant.length) return { ...summary, playoffsSynced, skipped: playoffsSynced === 0, reason: 'linked_matches_excluded_by_status' };

      const response = await this.goal.fixtures(leagueId);
      summary.queried = 1;
      summary.providerFixtureRows = response.rows;
      summary.providerFixtures = response.fixtures.length;
      const fixtures = response.fixtures;
      if (!fixtures.length) return { ...summary, reason: 'provider_no_fixtures' };
      const byId = new Map(fixtures.map((fixture) => [fixture.id, fixture]));
      for (const match of relevant) {
        let fixture = byId.get(match.goalApiFixtureId!);
        if (!fixture) { summary.ignored++; continue; }
        summary.providerMatchedFixtures++;
        summary.providerStatusCounts[fixture.status] = (summary.providerStatusCounts[fixture.status] ?? 0) + 1;
        if (this.isLiveStatus(fixture.status) ||
          (this.isFinalStatus(fixture.status) && (fixture.homeScore === null || fixture.awayScore === null))) {
          try {
            const detail = await this.goal.fixture(fixture.id);
            summary.queried++;
            if (detail) fixture = detail;
          } catch {
            summary.errors++;
            this.logger.warn('football-sync final fixture detail failed');
          }
        }
        const state = this.providerState(fixture);
        if (!state) {
          summary.ignored++;
          if (this.isFinalStatus(fixture.status)) {
            summary.finalWithoutScore++;
            if (!summary.finalScoreShapes.includes(fixture.scoreShape)) summary.finalScoreShapes.push(fixture.scoreShape);
          } else summary.unsupportedProviderStatuses++;
          continue;
        }
        try {
          if (await this.matches.syncGoalApiResult(match._id, { ...state, providerStatus: fixture.status })) {
            summary.updated++;
            if (state.status === MatchStatus.Finished) summary.finalized++;
          }
        } catch {
          summary.errors++;
          this.logger.warn('football-sync match update failed');
        }
      }
      return { ...summary, ...(summary.providerMatchedFixtures === 0 ? { reason: 'provider_no_linked_fixtures' } : {}) };
    } catch {
      summary.errors++;
      this.logger.warn('football-sync provider request failed');
      return { ...summary, reason: 'provider_unavailable' };
    } finally {
      await this.states.updateOne({ _id: this.stateId, leaseOwner: owner }, {
        $set: { lastCompletedAt: new Date(), lastResult: JSON.stringify(summary) },
        $unset: { leaseOwner: 1, leaseUntil: 1 },
      }).exec();
    }
  }

  private async linkPending(leagueId: string) {
    const now = new Date();
    const configuredDays = Number(this.config.get<string>('FOOTBALL_LINK_WINDOW_DAYS') ?? 21);
    const configuredTolerance = Number(this.config.get<string>('FOOTBALL_LINK_TOLERANCE_MINUTES') ?? 15);
    const days = Number.isFinite(configuredDays) ? Math.min(60, Math.max(1, configuredDays)) : 21;
    const tolerance = (Number.isFinite(configuredTolerance) ? Math.min(120, Math.max(1, configuredTolerance)) : 15) * 60_000;
    const from = new Date(now.getTime() - 24 * 60 * 60_000);
    const to = new Date(now.getTime() + days * 24 * 60 * 60_000);
    const pending = await this.matchModel.find({ goalApiFixtureId: { $exists: false }, kickoffAt: { $gte: from, $lte: to },
      status: { $in: [MatchStatus.Scheduled, MatchStatus.InProgress] } }).select('_id seasonId homeTeamId awayTeamId kickoffAt').lean().exec();
    const result = {
      totalUnlinked: pending.length, providerFixtureRows: 0, fixturesQueried: 0,
      linked: 0, ambiguous: 0, unmatched: 0, linkErrors: 0,
      missingLocalData: 0, teamMismatch: 0, seasonMismatch: 0, kickoffOutsideTolerance: 0, fixtureDataIncomplete: 0,
      unmatchedLocalTeams: [] as string[], providerTeams: [] as string[],
      teamMismatchDetails: [] as TeamMismatchDetail[], kickoffMismatchDetails: [] as KickoffMismatchDetail[],
    };
    if (!pending.length) return result;
    const teamIds = [...new Set(pending.flatMap((match) => [match.homeTeamId.toString(), match.awayTeamId.toString()]))];
    const teams = await this.teams.find({ _id: { $in: teamIds } }).select('_id name goalApiName goalApiTeamId').lean().exec();
    const names = new Map(teams.map((team) => [team._id.toString(), this.normalize(team.goalApiName ?? team.name)]));
    const externalIds = new Map(teams.map(t => [String(t._id), t.goalApiTeamId]));
    const sameTeam = (id: string, externalId: string | undefined, name: string | null) => {
      const saved = externalIds.get(id);
      if (saved && externalId) return saved === externalId;
      return !!name && this.normalize(name) === names.get(id);
    };
    const localNames = new Map(teams.map((team) => [team._id.toString(), team.name]));
    const aliases = new Map(teams.map((team) => [team._id.toString(), team.goalApiName ?? null]));
    const seasons = await this.seasons.find({ _id: { $in: [...new Set(pending.map((match) => match.seasonId.toString()))] } })
      .select('_id startDate endDate').lean().exec();
    const seasonDates = new Map(seasons.map((season) => [season._id.toString(), season]));
    const response = await this.goal.fixtures(leagueId, from, to);
    result.providerFixtureRows = response.rows;
    const fixtures = response.fixtures;
    result.fixturesQueried = fixtures.length;
    result.providerTeams = [...new Set(fixtures.flatMap((fixture) => [fixture.homeTeamName, fixture.awayTeamName]).filter((name): name is string => !!name))].sort();
    const apply = this.config.get<string>('FOOTBALL_LINK_MODE') === 'apply';
    for (const match of pending) {
      const home = names.get(match.homeTeamId.toString());
      const away = names.get(match.awayTeamId.toString());
      const season = seasonDates.get(match.seasonId.toString());
      if (!home || !away || !season?.startDate || !season.endDate) {
        result.unmatched++;
        result.missingLocalData++;
        continue;
      }
      const { startDate, endDate } = season;
      const sameTeams = fixtures.filter(fixture =>
        sameTeam(String(match.homeTeamId), fixture.homeTeamId, fixture.homeTeamName) &&
        sameTeam(String(match.awayTeamId), fixture.awayTeamId, fixture.awayTeamName));
      if (!sameTeams.length) {
        result.unmatched++;
        result.teamMismatch++;
        const localHome = localNames.get(match.homeTeamId.toString());
        const localAway = localNames.get(match.awayTeamId.toString());
        const reversedFixtureCandidates = fixtures
          .filter((fixture) => fixture.homeTeamName && fixture.awayTeamName &&
            this.normalize(fixture.homeTeamName) === away && this.normalize(fixture.awayTeamName) === home)
          .map((fixture) => ({
            homeTeamName: fixture.homeTeamName!, awayTeamName: fixture.awayTeamName!,
            kickoffAt: fixture.kickoffAt?.toISOString() ?? null,
          }));
        if (localHome) result.unmatchedLocalTeams.push(localHome);
        if (localAway) result.unmatchedLocalTeams.push(localAway);
        result.teamMismatchDetails.push({
          matchId: match._id.toString(), homeTeamId: match.homeTeamId.toString(), homeTeamName: localHome ?? null,
          homeGoalApiName: aliases.get(match.homeTeamId.toString()) ?? null,
          awayTeamId: match.awayTeamId.toString(), awayTeamName: localAway ?? null,
          awayGoalApiName: aliases.get(match.awayTeamId.toString()) ?? null,
          reversedFixtureCandidates,
        });
        continue;
      }
      const withKickoff = sameTeams.filter((fixture) => fixture.kickoffAt);
      if (!withKickoff.length) {
        result.unmatched++;
        result.fixtureDataIncomplete++;
        continue;
      }
      const inSeason = withKickoff.filter((fixture) => fixture.kickoffAt! >= startDate && fixture.kickoffAt! <= endDate);
      if (!inSeason.length) {
        result.unmatched++;
        result.seasonMismatch++;
        continue;
      }
      const candidates = inSeason.filter((fixture) =>
        Math.abs(fixture.kickoffAt!.getTime() - match.kickoffAt.getTime()) <= tolerance);
      if (!candidates.length) {
        result.unmatched++;
        result.kickoffOutsideTolerance++;
        result.kickoffMismatchDetails.push({
          matchId: match._id.toString(), homeTeamName: localNames.get(match.homeTeamId.toString()) ?? null,
          awayTeamName: localNames.get(match.awayTeamId.toString()) ?? null,
          localKickoffAt: match.kickoffAt.toISOString(), providerKickoffAt: inSeason.map((fixture) => fixture.kickoffAt!.toISOString()),
        });
        continue;
      }
      if (candidates.length > 1) {
        result.ambiguous++;
        continue;
      }
      if (!apply) { result.linked++; continue; }
      try {
        const updated = await this.matchModel.updateOne({ _id: match._id, goalApiFixtureId: { $exists: false } },
          { $set: { goalApiFixtureId: candidates[0].id } }).exec();
        if (updated.modifiedCount === 1) result.linked++;
      } catch {
        result.linkErrors++;
      }
    }
    result.unmatchedLocalTeams = [...new Set(result.unmatchedLocalTeams)].sort();
    return result;
  }

  private normalize(value: string) {
    return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  providerState(fixture: GoalFixture) {
    const status = fixture.status.trim().toUpperCase();
    if (this.isFinalStatus(status)) {
      if (fixture.homeScore === null || fixture.awayScore === null) return null;
      return { status: MatchStatus.Finished, homeScore: fixture.homeScore, awayScore: fixture.awayScore };
    }
    if (this.isLiveStatus(status)) {
      return { status: MatchStatus.InProgress, homeScore: fixture.homeScore ?? 0, awayScore: fixture.awayScore ?? 0 };
    }
    return null;
  }

  private isFinalStatus(status: string) {
    return ['FINISHED', 'FT', 'AET', 'PEN', 'AFTER_ET', 'AFTER_PEN'].includes(status.trim().toUpperCase());
  }

  private isLiveStatus(status: string) {
    return ['LIVE', 'IN_PLAY', 'IN_PROGRESS', 'FIRST_HALF', 'HALF_TIME', 'SECOND_HALF', 'EXTRA_TIME', 'PENALTIES']
      .includes(status.trim().toUpperCase());
  }

  private async acquire(owner: string, now: Date) {
    try {
      return await this.states.findOneAndUpdate({ _id: this.stateId, $or: [
      { leaseUntil: { $lte: now } }, { leaseUntil: { $exists: false } },
      ] }, { $set: { leaseOwner: owner, leaseUntil: new Date(now.getTime() + 285_000), lastStartedAt: now } },
      { returnDocument: 'after', upsert: true }).exec();
    } catch (error: unknown) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 11000) return null;
      throw error;
    }
  }

  async previewRoundFixtures(roundId: string, fromQuery?: string, toQuery?: string) {
    const round = await this.roundsService.requireOne(roundId);
    const season = await this.seasonsService.requireOne(round.seasonId.toString());

    let fromDate: Date;
    let toDate: Date;
    if (fromQuery && toQuery && !Number.isNaN(Date.parse(fromQuery)) && !Number.isNaN(Date.parse(toQuery))) {
      fromDate = new Date(fromQuery);
      toDate = new Date(toQuery);
    } else if (round.startDate && round.endDate) {
      fromDate = new Date(round.startDate.getTime() - 2 * 24 * 60 * 60_000);
      toDate = new Date(round.endDate.getTime() + 2 * 24 * 60 * 60_000);
    } else if (round.startDate) {
      fromDate = new Date(round.startDate.getTime() - 2 * 24 * 60 * 60_000);
      toDate = new Date(round.startDate.getTime() + 7 * 24 * 60 * 60_000);
    } else {
      const now = new Date();
      fromDate = new Date(now.getTime() - 7 * 24 * 60 * 60_000);
      toDate = new Date(now.getTime() + 14 * 24 * 60 * 60_000);
    }

    const leagueId = this.config.get<string>('GOAL_API_LEAGUE_ID')?.trim();
    if (!leagueId) {
      throw new BadRequestException('GOAL_API_LEAGUE_ID no está configurado en las variables de entorno');
    }

    const response = await this.goal.fixtures(leagueId, fromDate, toDate);
    const seasonTeams = await this.seasonsService.findTeams(season._id.toString());

    const teamMap = new Map<string, (typeof seasonTeams)[0]>();
    for (const t of seasonTeams) {
      teamMap.set(this.normalize(t.name), t);
      if (t.goalApiName) {
        teamMap.set(this.normalize(t.goalApiName), t);
      }
      if (t.shortName) {
        teamMap.set(this.normalize(t.shortName), t);
      }
    }

    const resolveTeam = (externalId: string | undefined, name: string) => {
      const saved = externalId && seasonTeams.find(team => team.goalApiTeamId === externalId);
      if (saved) return saved;
      const candidate = teamMap.get(name);
      return externalId && candidate?.goalApiTeamId ? undefined : candidate;
    };

    const existingMatches = await this.matchModel.find({ roundId: round._id }).lean().exec();
    const existingByFixtureId = new Set(
      (await this.matchModel.find({ goalApiFixtureId: { $exists: true, $ne: '' } }).select('goalApiFixtureId').lean().exec())
        .map((m) => m.goalApiFixtureId),
    );
    const existingPairsInRound = new Set(
      existingMatches.map((m) => `${m.homeTeamId.toString()}_${m.awayTeamId.toString()}`),
    );

    const fixtures = response.fixtures.map((fixture) => {
      const normHome = fixture.homeTeamName ? this.normalize(fixture.homeTeamName) : '';
      const normAway = fixture.awayTeamName ? this.normalize(fixture.awayTeamName) : '';
      const homeTeam = resolveTeam(fixture.homeTeamId, normHome);
      const awayTeam = resolveTeam(fixture.awayTeamId, normAway);

      let status: 'missing' | 'existing' | 'unmatched_team' = 'missing';
      let reason: string | undefined;

      if (!homeTeam || !awayTeam) {
        status = 'unmatched_team';
        const missingParts: string[] = [];
        if (!homeTeam && fixture.homeTeamName) missingParts.push(`Local: "${fixture.homeTeamName}"`);
        if (!awayTeam && fixture.awayTeamName) missingParts.push(`Visitante: "${fixture.awayTeamName}"`);
        reason = `Equipo(s) no encontrado(s) en la temporada (${missingParts.join(', ')})`;
      } else if (homeTeam.id === awayTeam.id) {
        status = 'unmatched_team';
        reason = 'Equipo local y visitante idénticos';
      } else if (existingByFixtureId.has(fixture.id)) {
        status = 'existing';
        reason = 'Ya importado previamente (mismo Goal API ID)';
      } else if (existingPairsInRound.has(`${homeTeam.id}_${awayTeam.id}`)) {
        status = 'existing';
        reason = 'Ya existe en esta jornada';
      }

      return {
        goalApiFixtureId: fixture.id,
        kickoffAt: fixture.kickoffAt ? fixture.kickoffAt.toISOString() : null,
        providerStatus: fixture.status,
        homeScore: fixture.homeScore,
        awayScore: fixture.awayScore,
        providerHomeTeamName: fixture.homeTeamName,
        providerAwayTeamName: fixture.awayTeamName,
        homeTeam: homeTeam ? { id: homeTeam.id, name: homeTeam.name, logoUrl: homeTeam.logoUrl } : null,
        awayTeam: awayTeam ? { id: awayTeam.id, name: awayTeam.name, logoUrl: awayTeam.logoUrl } : null,
        status,
        reason,
        canImport: status === 'missing' && !!fixture.kickoffAt,
      };
    }).sort((a, b) => {
      if (!a.kickoffAt) return 1;
      if (!b.kickoffAt) return -1;
      return Date.parse(a.kickoffAt) - Date.parse(b.kickoffAt);
    });

    return {
      roundId: round._id.toString(),
      roundNumber: round.number,
      from: fromDate.toISOString().slice(0, 10),
      to: toDate.toISOString().slice(0, 10),
      totalFound: fixtures.length,
      missingCount: fixtures.filter((i) => i.status === 'missing').length,
      existingCount: fixtures.filter((i) => i.status === 'existing').length,
      unmatchedCount: fixtures.filter((i) => i.status === 'unmatched_team').length,
      fixtures,
    };
  }

  async importRoundFixtures(roundId: string, dto: ImportRoundFixturesDto) {
    const round = await this.roundsService.requireOne(roundId);
    const season = await this.seasonsService.requireOne(round.seasonId.toString());

    let imported = 0;
    let skipped = 0;

    for (const item of dto.fixtures) {
      const homeTeamId = toObjectId(item.homeTeamId);
      const awayTeamId = toObjectId(item.awayTeamId);

      if (homeTeamId.equals(awayTeamId)) {
        this.logger.warn(`Skipping fixture ${item.goalApiFixtureId}: identical home and away team ${homeTeamId}`);
        skipped++;
        continue;
      }

      try {
        await this.seasonsService.requireTeams(season._id, [homeTeamId, awayTeamId]);
      } catch (err) {
        this.logger.warn(`Skipping fixture ${item.goalApiFixtureId}: teams not in season (${homeTeamId}, ${awayTeamId}): ${err}`);
        skipped++;
        continue;
      }

      const duplicateGoal = await this.matchModel.exists({ goalApiFixtureId: item.goalApiFixtureId });
      if (duplicateGoal) {
        this.logger.warn(`Skipping fixture ${item.goalApiFixtureId}: already exists by goalApiFixtureId`);
        skipped++;
        continue;
      }

      const duplicateRound = await this.matchModel.exists({
        roundId: round._id,
        homeTeamId,
        awayTeamId,
      });
      if (duplicateRound) {
        this.logger.warn(`Skipping fixture ${item.goalApiFixtureId}: matchup already exists in round`);
        skipped++;
        continue;
      }

      const homeScore = typeof item.homeScore === 'number' && Number.isInteger(item.homeScore) ? item.homeScore : undefined;
      const awayScore = typeof item.awayScore === 'number' && Number.isInteger(item.awayScore) ? item.awayScore : undefined;

      let status = MatchStatus.Scheduled;
      let result: MatchOutcome | undefined;
      if (item.providerStatus && this.isFinalStatus(item.providerStatus)) {
        status = MatchStatus.Finished;
        if (homeScore !== undefined && awayScore !== undefined) {
          if (homeScore > awayScore) result = MatchOutcome.Home;
          else if (homeScore < awayScore) result = MatchOutcome.Away;
          else result = MatchOutcome.Draw;
        }
      } else if (item.providerStatus && this.isLiveStatus(item.providerStatus)) {
        status = MatchStatus.InProgress;
      }

      try {
        const matchDoc: Record<string, unknown> = {
          seasonId: season._id,
          roundId: round._id,
          homeTeamId,
          awayTeamId,
          kickoffAt: new Date(item.kickoffAt),
          status,
          goalApiFixtureId: item.goalApiFixtureId,
          goalApiLastSyncAt: new Date(),
          goalApiStatus: item.providerStatus,
        };
        if (homeScore !== undefined) matchDoc.homeScore = homeScore;
        if (awayScore !== undefined) matchDoc.awayScore = awayScore;
        if (result !== undefined) matchDoc.result = result;

        await this.matchModel.create(matchDoc);
        imported++;
      } catch (e) {
        this.logger.error(`Failed to import fixture ${item.goalApiFixtureId}: ${e}`);
        skipped++;
      }
    }

    return { imported, skipped };
  }
}
