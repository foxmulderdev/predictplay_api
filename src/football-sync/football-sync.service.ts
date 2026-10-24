import { Injectable, Logger } from '@nestjs/common';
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
    @InjectModel(Match.name) private readonly matchModel: Model<Match>,
    @InjectModel(Team.name) private readonly teams: Model<Team>,
    @InjectModel(Season.name) private readonly seasons: Model<Season>,
    @InjectModel(FootballSyncState.name) private readonly states: Model<FootballSyncState>,
  ) {}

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
      if (!relevant.length) return { ...summary, skipped: true, reason: 'linked_matches_excluded_by_status' };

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
    const teams = await this.teams.find({ _id: { $in: teamIds } }).select('_id name goalApiName').lean().exec();
    const names = new Map(teams.map((team) => [team._id.toString(), this.normalize(team.goalApiName ?? team.name)]));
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
      const sameTeams = fixtures.filter((fixture) => fixture.homeTeamName && fixture.awayTeamName &&
        this.normalize(fixture.homeTeamName) === home && this.normalize(fixture.awayTeamName) === away);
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

  private providerState(fixture: GoalFixture) {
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
}
