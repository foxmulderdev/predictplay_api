import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { isObjectIdOrHexString, Model, Types } from 'mongoose';
import { Pool } from './schemas/pool.schema.js';
import type { PoolDocument } from './schemas/pool.schema.js';
import { PoolMember } from './schemas/pool-member.schema.js';
import { PoolRound } from './schemas/pool-round.schema.js';
import {
  PoolPlayoff,
  PoolPlayoffStatus,
} from './schemas/pool-playoff.schema.js';
import type { PoolPlayoffDocument } from './schemas/pool-playoff.schema.js';
import { PoolPlayoffSlot } from './schemas/pool-playoff-slot.schema.js';
import type { PoolPlayoffSlotDocument } from './schemas/pool-playoff-slot.schema.js';
import { PoolPlayoffMatch } from './schemas/pool-playoff-match.schema.js';
import { GroupMember, GroupRole } from '../groups/schemas/group-member.schema.js';
import { Team } from '../teams/schemas/team.schema.js';
import { Round } from '../rounds/schemas/round.schema.js';
import { Match, MatchStatus } from '../matches/schemas/match.schema.js';
import { User } from '../users/schemas/user.schema.js';
import { UserRole } from '../users/user-role.enum.js';
import type { toPublicUser } from '../users/schemas/user.schema.js';
import { CreatePoolPlayoffDto } from './dto/create-pool-playoff.dto.js';
import { UpdatePlayoffSlotPaymentDto } from './dto/update-playoff-slot-payment.dto.js';
import { UpdatePoolPlayoffFeeDto } from './dto/update-pool-playoff-fee.dto.js';
import { UpdatePoolPlayoffRoundsDto } from './dto/update-pool-playoff-rounds.dto.js';
import { ResolvePlayoffFinalDto } from './dto/resolve-playoff-final.dto.js';
import { UpsertPlayoffLegDto } from './dto/upsert-playoff-leg.dto.js';
import { GoalApiService } from '../football-sync/goal-api.service.js';
import type { GoalFixture } from '../football-sync/goal-api.service.js';
import { buildLigaMxBracket } from './playoff-bracket.helper.js';

type AuthenticatedUser = ReturnType<typeof toPublicUser>;

export interface PlayoffTeamSummary {
  id: string;
  name: string;
  shortName?: string;
  logoUrl?: string;
}

export interface PlayoffUserSummary {
  id: string;
  name: string;
}

export interface PlayoffSlotView {
  id: string;
  seed: number;
  team: PlayoffTeamSummary;
  user: PlayoffUserSummary | null;
  drawnAt?: Date;
  paid: boolean;
  paidAt?: Date;
}

export interface PlayoffPaymentParticipantView {
  slotId: string;
  user: PlayoffUserSummary;
  paid: boolean;
  paidAt?: Date;
}

export interface PlayoffLegMatchView {
  id: string;
  roundId: string;
  legNumber: 1 | 2;
  homeTeamId: string;
  awayTeamId: string;
  kickoffAt: Date;
  homeScore?: number;
  awayScore?: number;
  status: MatchStatus;
}

export interface PlayoffBracketTeamSlot {
  seed: number;
  team: PlayoffTeamSummary;
  user: PlayoffUserSummary | null;
  aggregateScore: number;
}

export interface PlayoffBracketTie {
  tieId: string;
  roundIndex: number;
  roundName: string;
  teamA: PlayoffBracketTeamSlot | null;
  teamB: PlayoffBracketTeamSlot | null;
  legs: PlayoffLegMatchView[];
  winnerTeamId: string | null;
  isTiedOnAggregate: boolean;
  decidedBy: 'aggregate' | 'seed' | 'penalties' | null;
}

export interface PlayoffBracketRound {
  roundIndex: number;
  name: string;
  ties: PlayoffBracketTie[];
}

export interface PoolPlayoffResponse {
  configured: boolean;
  playoff: {
    id: string;
    poolId: string;
    seasonId: string;
    status: PoolPlayoffStatus;
    totalTeams: number;
    occupiedCount: number;
    entryFee: number;
    expectedPot: number;
    collectedPot: number;
    roundIds: string[];
    isDrawComplete: boolean;
    mySlot: PlayoffSlotView | null;
    participants: PlayoffPaymentParticipantView[];
    bracket: PlayoffBracketRound[] | null;
  } | null;
}

@Injectable()
export class PoolPlayoffService {
  constructor(
    @InjectModel(Pool.name) private readonly poolModel: Model<Pool>,
    @InjectModel(PoolMember.name) private readonly poolMemberModel: Model<PoolMember>,
    @InjectModel(PoolRound.name) private readonly poolRoundModel: Model<PoolRound>,
    @InjectModel(GroupMember.name) private readonly groupMemberModel: Model<GroupMember>,
    @InjectModel(PoolPlayoff.name) private readonly playoffModel: Model<PoolPlayoff>,
    @InjectModel(PoolPlayoffSlot.name) private readonly slotModel: Model<PoolPlayoffSlot>,
    @InjectModel(PoolPlayoffMatch.name) private readonly playoffMatchModel: Model<PoolPlayoffMatch>,
    @InjectModel(Team.name) private readonly teamModel: Model<Team>,
    @InjectModel(Round.name) private readonly roundModel: Model<Round>,
    @InjectModel(Match.name) private readonly matchModel: Model<Match>,
    @InjectModel(User.name) private readonly userModel: Model<User>,
    private readonly goalApiService: GoalApiService,
    private readonly configService: ConfigService,
  ) {}

  private toObjectId(id: string, label: string): Types.ObjectId {
    if (!isObjectIdOrHexString(id)) {
      throw new BadRequestException(`Invalid ${label}.`);
    }
    return new Types.ObjectId(id);
  }

  private async findPoolOrThrow(poolId: string): Promise<PoolDocument> {
    const poolObjectId = this.toObjectId(poolId, 'poolId');
    const pool = await this.poolModel.findById(poolObjectId).exec();
    if (!pool) {
      throw new NotFoundException('Pool not found.');
    }
    return pool;
  }

  private async isPoolManager(user: AuthenticatedUser, pool: PoolDocument): Promise<boolean> {
    if (user.role === UserRole.Admin) {
      return true;
    }
    const userObjectId = this.toObjectId(user.id, 'userId');
    if (pool.createdBy.equals(userObjectId)) {
      return true;
    }
    const groupMember = await this.groupMemberModel
      .findOne({ groupId: pool.groupId, userId: userObjectId })
      .exec();
    return Boolean(groupMember && groupMember.role === GroupRole.Owner);
  }

  private async requirePoolMemberOrManager(
    user: AuthenticatedUser,
    pool: PoolDocument,
  ): Promise<boolean> {
    const isManager = await this.isPoolManager(user, pool);
    if (isManager) {
      return true;
    }
    const userObjectId = this.toObjectId(user.id, 'userId');
    const [poolMember, groupMember] = await Promise.all([
      this.poolMemberModel.findOne({ poolId: pool._id, userId: userObjectId }).exec(),
      this.groupMemberModel.findOne({ groupId: pool.groupId, userId: userObjectId }).exec(),
    ]);
    if (!poolMember && !groupMember) {
      throw new ForbiddenException('You do not have access to this pool.');
    }
    return false;
  }

  private isPowerOfTwo(value: number): boolean {
    return value >= 2 && (value & (value - 1)) === 0;
  }

  private buildInitialSeedOrder(totalTeams: number): number[] {
    if (totalTeams === 8) {
      return [1, 8, 4, 5, 3, 6, 2, 7];
    }
    let order = [1, 2];
    while (order.length < totalTeams) {
      const nextSum = order.length * 2 + 1;
      const expanded: number[] = [];
      for (const seed of order) {
        expanded.push(seed, nextSum - seed);
      }
      order = expanded;
    }
    return order;
  }

  private getRoundLabel(teamsInRound: number, roundIndex: number): string {
    switch (teamsInRound) {
      case 2:
        return 'Final';
      case 4:
        return 'Semifinales';
      case 8:
        return 'Cuartos de Final';
      case 16:
        return 'Octavos de Final';
      default:
        return `Ronda ${roundIndex + 1}`;
    }
  }

  async createPlayoff(
    user: AuthenticatedUser,
    poolId: string,
    dto: CreatePoolPlayoffDto,
  ): Promise<PoolPlayoffResponse> {
    const pool = await this.findPoolOrThrow(poolId);
    const isManager = await this.isPoolManager(user, pool);
    if (!isManager) {
      throw new ForbiddenException('Only the pool owner or admin can configure the playoff.');
    }

    const existing = await this.playoffModel.findOne({ poolId: pool._id }).exec();
    if (existing) {
      throw new ConflictException('This pool already has a playoff configured.');
    }

    const totalTeams = dto.teams.length;
    if (!this.isPowerOfTwo(totalTeams) || totalTeams > 16) {
      throw new BadRequestException('Playoff team count must be 2, 4, 8, or 16.');
    }

    const teamIds = dto.teams.map((entry) => entry.teamId);
    const seeds = dto.teams.map((entry) => entry.seed);
    if (new Set(teamIds).size !== totalTeams) {
      throw new BadRequestException('Duplicate teams are not allowed.');
    }
    if (new Set(seeds).size !== totalTeams) {
      throw new BadRequestException('Duplicate seeds are not allowed.');
    }
    const invalidSeed = seeds.some((seed) => seed < 1 || seed > totalTeams);
    if (invalidSeed) {
      throw new BadRequestException(`Seeds must be between 1 and ${totalTeams}.`);
    }

    const teamObjectIds = teamIds.map((id) => this.toObjectId(id, 'teamId'));
    const foundTeamsCount = await this.teamModel
      .countDocuments({ _id: { $in: teamObjectIds } })
      .exec();
    if (foundTeamsCount !== totalTeams) {
      throw new BadRequestException('One or more teams do not exist.');
    }

    const roundObjectIds = (dto.roundIds ?? []).map((id) => this.toObjectId(id, 'roundId'));
    if (roundObjectIds.length > 0) {
      const roundsCount = await this.roundModel
        .countDocuments({ _id: { $in: roundObjectIds }, seasonId: pool.seasonId })
        .exec();
      if (roundsCount !== roundObjectIds.length) {
        throw new BadRequestException('One or more rounds do not belong to the pool season.');
      }
    }

    const createdBy = this.toObjectId(user.id, 'userId');
    const playoff = await this.playoffModel.create({
      poolId: pool._id,
      seasonId: pool.seasonId,
      createdBy,
      status: PoolPlayoffStatus.Open,
      totalTeams,
      entryFee: dto.entryFee,
      roundIds: roundObjectIds,
    });

    await this.slotModel.insertMany(
      dto.teams.map((entry) => ({
        playoffId: playoff._id,
        poolId: pool._id,
        teamId: this.toObjectId(entry.teamId, 'teamId'),
        seed: entry.seed,
        userId: null,
        paid: false,
      })),
    );

    return this.getPlayoff(user, poolId);
  }

  async getPlayoff(user: AuthenticatedUser, poolId: string): Promise<PoolPlayoffResponse> {
    const pool = await this.findPoolOrThrow(poolId);
    const isManager = await this.requirePoolMemberOrManager(user, pool);

    const playoff = await this.playoffModel.findOne({ poolId: pool._id }).exec();
    if (!playoff) {
      return { configured: false, playoff: null };
    }

    return this.buildPlayoffResponse(playoff, user.id, isManager);
  }

  private normalizeTeamName(value: string): string {
    return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  private mapGoalStatus(fixture: GoalFixture): {
    status: MatchStatus;
    homeScore?: number;
    awayScore?: number;
  } {
    const status = fixture.status.trim().toUpperCase();
    if (['FINISHED', 'FT', 'AET', 'PEN', 'AFTER_ET', 'AFTER_PEN'].includes(status)) {
      if (fixture.homeScore !== null && fixture.awayScore !== null) {
        return { status: MatchStatus.Finished, homeScore: fixture.homeScore, awayScore: fixture.awayScore };
      }
    }
    if (
      ['LIVE', 'IN_PLAY', 'IN_PROGRESS', 'FIRST_HALF', 'HALF_TIME', 'SECOND_HALF', 'EXTRA_TIME', 'PENALTIES'].includes(
        status,
      )
    ) {
      return {
        status: MatchStatus.InProgress,
        homeScore: fixture.homeScore ?? 0,
        awayScore: fixture.awayScore ?? 0,
      };
    }
    return {
      status: MatchStatus.Scheduled,
      ...(fixture.homeScore !== null ? { homeScore: fixture.homeScore } : {}),
      ...(fixture.awayScore !== null ? { awayScore: fixture.awayScore } : {}),
    };
  }

  async syncAllActivePlayoffs(): Promise<number> {
    const activePlayoffs = await this.playoffModel
      .find({ status: PoolPlayoffStatus.Locked })
      .exec();
    for (const playoff of activePlayoffs) {
      await this.syncPlayoffMatches(playoff);
    }
    return activePlayoffs.length;
  }

  async syncAndGetPlayoff(user: AuthenticatedUser, poolId: string): Promise<PoolPlayoffResponse> {
    const pool = await this.findPoolOrThrow(poolId);
    const isManager = await this.requirePoolMemberOrManager(user, pool);

    const playoff = await this.playoffModel.findOne({ poolId: pool._id }).exec();
    if (!playoff) {
      return { configured: false, playoff: null };
    }

    await this.syncPlayoffMatches(playoff);

    return this.buildPlayoffResponse(playoff, user.id, isManager);
  }

  private async syncPlayoffMatches(playoff: PoolPlayoffDocument): Promise<void> {
    const leagueId = this.configService.get<string>('GOAL_API_LEAGUE_ID')?.trim();
    if (!leagueId || playoff.status === PoolPlayoffStatus.Open) {
      return;
    }

    const slots = await this.slotModel.find({ playoffId: playoff._id }).lean().exec();
    const teamIds = slots.map((slot) => slot.teamId);
    const [teams, existingMatches] = await Promise.all([
      this.teamModel
        .find({ _id: { $in: teamIds } })
        .select('_id name shortName goalApiName')
        .lean()
        .exec(),
      this.playoffMatchModel
        .find({ playoffId: playoff._id })
        .sort({ kickoffAt: 1 })
        .lean()
        .exec(),
    ]);

    const teamByNormalizedName = new Map<string, Types.ObjectId>();
    const slotViews: PlayoffSlotView[] = slots.map((slot) => {
      const team = teams.find((t) => t._id.equals(slot.teamId));
      return {
        id: slot._id.toString(),
        seed: slot.seed,
        team: {
          id: slot.teamId.toString(),
          name: team?.name ?? 'Equipo',
          shortName: team?.shortName,
        },
        user: null,
        paid: slot.paid,
      };
    });

    for (const team of teams) {
      teamByNormalizedName.set(this.normalizeTeamName(team.name), team._id);
      if (team.goalApiName) {
        teamByNormalizedName.set(this.normalizeTeamName(team.goalApiName), team._id);
      }
      if (team.shortName) {
        teamByNormalizedName.set(this.normalizeTeamName(team.shortName), team._id);
      }
    }

    const bracket = buildLigaMxBracket(playoff.totalTeams, slotViews, existingMatches);
    const activeTies: Array<{ roundIndex: number; teamAId: string; teamBId: string }> = [];
    for (const round of bracket) {
      for (const tie of round.ties) {
        if (tie.teamA && tie.teamB) {
          activeTies.push({
            roundIndex: round.roundIndex,
            teamAId: tie.teamA.team.id,
            teamBId: tie.teamB.team.id,
          });
        }
      }
    }

    if (activeTies.length === 0) {
      return;
    }

    const regularPoolRounds = await this.poolRoundModel
      .find({ poolId: playoff.poolId })
      .select('roundId')
      .lean()
      .exec();
    const regularRoundIds = regularPoolRounds.map((item) => item.roundId);
    const lastRegularMatch = regularRoundIds.length
      ? await this.matchModel
          .findOne({ roundId: { $in: regularRoundIds } })
          .sort({ kickoffAt: -1 })
          .select('kickoffAt')
          .lean()
          .exec()
      : null;

    const minKickoffAt = lastRegularMatch?.kickoffAt
      ? new Date(lastRegularMatch.kickoffAt.getTime() + 6 * 3_600_000)
      : new Date(playoff.createdAt.getTime() - 2 * 86_400_000);

    await this.playoffMatchModel
      .deleteMany({
        playoffId: playoff._id,
        goalApiFixtureId: { $exists: true, $ne: null },
        kickoffAt: { $lte: minKickoffAt },
      })
      .exec();

    const goalResponse = await this.goalApiService.fixtures(leagueId, minKickoffAt);

    for (const fixture of goalResponse.fixtures) {
      if (!fixture.homeTeamName || !fixture.awayTeamName || !fixture.kickoffAt) {
        continue;
      }
      if (fixture.kickoffAt <= minKickoffAt) {
        continue;
      }
      const homeId = teamByNormalizedName.get(this.normalizeTeamName(fixture.homeTeamName));
      const awayId = teamByNormalizedName.get(this.normalizeTeamName(fixture.awayTeamName));
      if (!homeId || !awayId) {
        continue;
      }

      const homeStr = homeId.toString();
      const awayStr = awayId.toString();
      const matchedTie = activeTies.find(
        (tie) =>
          (tie.teamAId === homeStr && tie.teamBId === awayStr) ||
          (tie.teamAId === awayStr && tie.teamBId === homeStr),
      );
      if (!matchedTie) {
        continue;
      }

      const mapped = this.mapGoalStatus(fixture);
      const legNumber: 1 | 2 = homeStr === matchedTie.teamBId ? 1 : 2;
      await this.playoffMatchModel
        .findOneAndUpdate(
          { playoffId: playoff._id, goalApiFixtureId: fixture.id },
          {
            $set: {
              playoffId: playoff._id,
              roundIndex: matchedTie.roundIndex,
              legNumber,
              homeTeamId: homeId,
              awayTeamId: awayId,
              kickoffAt: fixture.kickoffAt,
              status: mapped.status,
              ...(typeof mapped.homeScore === 'number' ? { homeScore: mapped.homeScore } : {}),
              ...(typeof mapped.awayScore === 'number' ? { awayScore: mapped.awayScore } : {}),
            },
          },
          { upsert: true, new: true },
        )
        .exec();
    }
  }

  async drawTeam(user: AuthenticatedUser, poolId: string): Promise<PoolPlayoffResponse> {
    const pool = await this.findPoolOrThrow(poolId);
    const userObjectId = this.toObjectId(user.id, 'userId');
    const isMember = await this.poolMemberModel
      .exists({ poolId: pool._id, userId: userObjectId })
      .exec();
    if (!isMember) {
      throw new ForbiddenException('You must join the pool before entering the playoff.');
    }

    const playoff = await this.playoffModel.findOne({ poolId: pool._id }).exec();
    if (!playoff) {
      throw new NotFoundException('Playoff is not configured for this pool.');
    }
    if (playoff.status !== PoolPlayoffStatus.Open) {
      throw new ConflictException('The playoff draw is already closed.');
    }

    const existingUserSlot = await this.slotModel
      .findOne({ playoffId: playoff._id, userId: userObjectId })
      .exec();
    if (existingUserSlot) {
      throw new ConflictException('You already drew a team for this playoff.');
    }

    const availableSlots = await this.slotModel
      .find({ playoffId: playoff._id, userId: null })
      .select('_id')
      .lean()
      .exec();

    if (availableSlots.length === 0) {
      throw new ConflictException('All playoff teams have already been drawn.');
    }

    const shuffled = [...availableSlots];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    let claimedSlot: PoolPlayoffSlotDocument | null = null;
    for (const candidate of shuffled) {
      try {
        claimedSlot = await this.slotModel
          .findOneAndUpdate(
            { _id: candidate._id, userId: null },
            { $set: { userId: userObjectId, drawnAt: new Date() } },
            { new: true },
          )
          .exec();
        if (claimedSlot) {
          break;
        }
      } catch (error: unknown) {
        if (
          typeof error === 'object' &&
          error !== null &&
          'code' in error &&
          (error as { code?: number }).code === 11000
        ) {
          throw new ConflictException('You already drew a team for this playoff.');
        }
        throw error;
      }
    }

    if (!claimedSlot) {
      throw new ConflictException('All playoff teams have already been drawn.');
    }

    const remainingCount = await this.slotModel
      .countDocuments({ playoffId: playoff._id, userId: null })
      .exec();
    if (remainingCount === 0) {
      await this.playoffModel
        .updateOne(
          { _id: playoff._id, status: PoolPlayoffStatus.Open },
          { $set: { status: PoolPlayoffStatus.Locked } },
        )
        .exec();
      playoff.status = PoolPlayoffStatus.Locked;
    }

    const isManager = await this.isPoolManager(user, pool);
    return this.buildPlayoffResponse(playoff, user.id, isManager);
  }

  async updateSlotPayment(
    user: AuthenticatedUser,
    poolId: string,
    slotId: string,
    dto: UpdatePlayoffSlotPaymentDto,
  ): Promise<PoolPlayoffResponse> {
    const pool = await this.findPoolOrThrow(poolId);
    const isManager = await this.isPoolManager(user, pool);
    if (!isManager) {
      throw new ForbiddenException('Only the pool owner or admin can update playoff payments.');
    }

    const playoff = await this.playoffModel.findOne({ poolId: pool._id }).exec();
    if (!playoff) {
      throw new NotFoundException('Playoff not found.');
    }

    const slotObjectId = this.toObjectId(slotId, 'slotId');
    const slot = await this.slotModel
      .findOne({ _id: slotObjectId, playoffId: playoff._id })
      .exec();
    if (!slot) {
      throw new NotFoundException('Playoff slot not found.');
    }
    if (!slot.userId) {
      throw new BadRequestException('Cannot mark payment on an unassigned slot.');
    }

    slot.paid = dto.paid;
    slot.paidAt = dto.paid ? new Date() : undefined;
    await slot.save();

    return this.buildPlayoffResponse(playoff, user.id, true);
  }

  async updateEntryFee(
    user: AuthenticatedUser,
    poolId: string,
    dto: UpdatePoolPlayoffFeeDto,
  ): Promise<PoolPlayoffResponse> {
    const pool = await this.findPoolOrThrow(poolId);
    const isManager = await this.isPoolManager(user, pool);
    if (!isManager) {
      throw new ForbiddenException('Only the pool owner or admin can update the playoff entry fee.');
    }

    const playoff = await this.playoffModel.findOne({ poolId: pool._id }).exec();
    if (!playoff) {
      throw new NotFoundException('Playoff not found.');
    }

    playoff.entryFee = dto.entryFee;
    await playoff.save();

    return this.buildPlayoffResponse(playoff, user.id, true);
  }

  async updateRounds(
    user: AuthenticatedUser,
    poolId: string,
    dto: UpdatePoolPlayoffRoundsDto,
  ): Promise<PoolPlayoffResponse> {
    const pool = await this.findPoolOrThrow(poolId);
    const isManager = await this.isPoolManager(user, pool);
    if (!isManager) {
      throw new ForbiddenException('Only the pool owner or admin can update playoff rounds.');
    }

    const playoff = await this.playoffModel.findOne({ poolId: pool._id }).exec();
    if (!playoff) {
      throw new NotFoundException('Playoff not found.');
    }

    const roundObjectIds = dto.roundIds.map((id) => this.toObjectId(id, 'roundId'));
    if (roundObjectIds.length > 0) {
      const roundsCount = await this.roundModel
        .countDocuments({ _id: { $in: roundObjectIds }, seasonId: pool.seasonId })
        .exec();
      if (roundsCount !== roundObjectIds.length) {
        throw new BadRequestException('One or more rounds do not belong to the pool season.');
      }
    }

    playoff.roundIds = roundObjectIds;
    await playoff.save();

    return this.buildPlayoffResponse(playoff, user.id, true);
  }

  private async buildPlayoffResponse(
    playoff: PoolPlayoffDocument,
    currentUserId: string,
    isManager: boolean,
  ): Promise<PoolPlayoffResponse> {
    const slots = await this.slotModel
      .find({ playoffId: playoff._id })
      .sort({ seed: 1 })
      .lean()
      .exec();

    const teamIds = slots.map((slot) => slot.teamId);
    const userIds = slots
      .map((slot) => slot.userId)
      .filter((id): id is Types.ObjectId => id !== null);

    const [teams, users] = await Promise.all([
      this.teamModel
        .find({ _id: { $in: teamIds } })
        .select('name shortName logoUrl')
        .lean()
        .exec(),
      userIds.length > 0
        ? this.userModel.find({ _id: { $in: userIds } }).select('name').lean().exec()
        : Promise.resolve([]),
    ]);

    const teamMap = new Map<string, PlayoffTeamSummary>(
      teams.map((team) => [
        team._id.toString(),
        {
          id: team._id.toString(),
          name: team.name,
          shortName: team.shortName,
          logoUrl: team.logoUrl,
        },
      ]),
    );
    const userMap = new Map<string, PlayoffUserSummary>(
      users.map((u) => [u._id.toString(), { id: u._id.toString(), name: u.name }]),
    );

    const occupiedSlots = slots.filter((slot) => slot.userId !== null);
    const occupiedCount = occupiedSlots.length;
    const isDrawComplete =
      occupiedCount === playoff.totalTeams && playoff.status !== PoolPlayoffStatus.Open;

    const toSlotView = (slot: (typeof slots)[number]): PlayoffSlotView => {
      const team = teamMap.get(slot.teamId.toString()) ?? {
        id: slot.teamId.toString(),
        name: 'Equipo',
      };
      const userSummary = slot.userId ? (userMap.get(slot.userId.toString()) ?? null) : null;
      return {
        id: slot._id.toString(),
        seed: slot.seed,
        team,
        user: userSummary,
        drawnAt: slot.drawnAt,
        paid: slot.paid,
        paidAt: slot.paidAt,
      };
    };

    const myRawSlot = slots.find((slot) => slot.userId?.toString() === currentUserId);
    const mySlot = myRawSlot ? toSlotView(myRawSlot) : null;

    const participants: PlayoffPaymentParticipantView[] = isManager || isDrawComplete
      ? occupiedSlots
          .map((slot) => ({
            slotId: slot._id.toString(),
            user: userMap.get(slot.userId!.toString()) ?? {
              id: slot.userId!.toString(),
              name: 'Participante',
            },
            paid: slot.paid,
            paidAt: slot.paidAt,
          }))
          .sort((a, b) => a.user.name.localeCompare(b.user.name))
      : [];

    const paidCount = occupiedSlots.filter((slot) => slot.paid).length;
    const expectedPot = playoff.entryFee * playoff.totalTeams;
    const collectedPot = playoff.entryFee * paidCount;

    let bracket: PlayoffBracketRound[] | null = null;
    if (isDrawComplete) {
      const slotViews = slots.map(toSlotView);
      bracket = await this.buildBracket(playoff, slotViews);
    }

    return {
      configured: true,
      playoff: {
        id: playoff._id.toString(),
        poolId: playoff.poolId.toString(),
        seasonId: playoff.seasonId.toString(),
        status: playoff.status,
        totalTeams: playoff.totalTeams,
        occupiedCount,
        entryFee: playoff.entryFee,
        expectedPot,
        collectedPot,
        roundIds: playoff.roundIds.map((id) => id.toString()),
        isDrawComplete,
        mySlot,
        participants,
        bracket,
      },
    };
  }

  async resolveFinalWinner(
    user: AuthenticatedUser,
    poolId: string,
    dto: ResolvePlayoffFinalDto,
  ): Promise<PoolPlayoffResponse> {
    const pool = await this.findPoolOrThrow(poolId);
    const isManager = await this.isPoolManager(user, pool);
    if (!isManager) {
      throw new ForbiddenException('Only the pool owner or admin can resolve the playoff final.');
    }

    const playoff = await this.playoffModel.findOne({ poolId: pool._id }).exec();
    if (!playoff) {
      throw new NotFoundException('Playoff not found.');
    }

    const current = await this.buildPlayoffResponse(playoff, user.id, true);
    const bracket = current.playoff?.bracket ?? [];
    const finalRound = bracket[bracket.length - 1];
    const finalTie = finalRound?.ties[0];
    if (!finalTie || !finalTie.teamA || !finalTie.teamB) {
      throw new BadRequestException('Finalists are not defined yet.');
    }
    if (
      dto.winnerTeamId !== finalTie.teamA.team.id &&
      dto.winnerTeamId !== finalTie.teamB.team.id
    ) {
      throw new BadRequestException('Selected winner is not a finalist.');
    }

    const winnerObjectId = this.toObjectId(dto.winnerTeamId, 'winnerTeamId');
    const lastLeg = finalTie.legs[finalTie.legs.length - 1];
    if (!lastLeg) {
      throw new BadRequestException('Final matches have not been recorded yet.');
    }

    await this.playoffMatchModel
      .updateOne(
        { _id: this.toObjectId(lastLeg.id, 'matchId'), playoffId: playoff._id },
        { $set: { penaltyWinnerTeamId: winnerObjectId } },
      )
      .exec();

    return this.buildPlayoffResponse(playoff, user.id, true);
  }

  async upsertMatchLeg(
    user: AuthenticatedUser,
    poolId: string,
    dto: UpsertPlayoffLegDto,
  ): Promise<PoolPlayoffResponse> {
    const pool = await this.findPoolOrThrow(poolId);
    const isManager = await this.isPoolManager(user, pool);
    if (!isManager) {
      throw new ForbiddenException('Only the pool owner or admin can manage playoff matches.');
    }

    const playoff = await this.playoffModel.findOne({ poolId: pool._id }).exec();
    if (!playoff) {
      throw new NotFoundException('Playoff not found.');
    }

    if (dto.homeTeamId === dto.awayTeamId) {
      throw new BadRequestException('Home and away teams must be different.');
    }

    const homeTeamObjectId = this.toObjectId(dto.homeTeamId, 'homeTeamId');
    const awayTeamObjectId = this.toObjectId(dto.awayTeamId, 'awayTeamId');

    const matchingSlots = await this.slotModel
      .countDocuments({
        playoffId: playoff._id,
        teamId: { $in: [homeTeamObjectId, awayTeamObjectId] },
      })
      .exec();
    if (matchingSlots !== 2) {
      throw new BadRequestException('Both teams must belong to this playoff.');
    }

    const existing = await this.playoffMatchModel
      .findOne({
        playoffId: playoff._id,
        roundIndex: dto.roundIndex,
        legNumber: dto.legNumber,
        $or: [
          { homeTeamId: homeTeamObjectId, awayTeamId: awayTeamObjectId },
          { homeTeamId: awayTeamObjectId, awayTeamId: homeTeamObjectId },
        ],
      })
      .exec();

    const kickoffAt = dto.kickoffAt ? new Date(dto.kickoffAt) : existing?.kickoffAt ?? new Date();

    if (existing) {
      existing.homeTeamId = homeTeamObjectId;
      existing.awayTeamId = awayTeamObjectId;
      existing.kickoffAt = kickoffAt;
      existing.homeScore = dto.homeScore;
      existing.awayScore = dto.awayScore;
      existing.status = dto.status;
      await existing.save();
    } else {
      await this.playoffMatchModel.create({
        playoffId: playoff._id,
        roundIndex: dto.roundIndex,
        legNumber: dto.legNumber,
        homeTeamId: homeTeamObjectId,
        awayTeamId: awayTeamObjectId,
        kickoffAt,
        homeScore: dto.homeScore,
        awayScore: dto.awayScore,
        status: dto.status,
      });
    }

    return this.buildPlayoffResponse(playoff, user.id, true);
  }

  private async buildBracket(
    playoff: PoolPlayoffDocument,
    slotViews: PlayoffSlotView[],
  ): Promise<PlayoffBracketRound[]> {
    const matches = await this.playoffMatchModel
      .find({ playoffId: playoff._id })
      .sort({ kickoffAt: 1 })
      .lean()
      .exec();
    const rounds = buildLigaMxBracket(playoff.totalTeams, slotViews, matches);
    const finalRound = rounds[rounds.length - 1];
    const championId = finalRound?.ties[0]?.winnerTeamId;
    if (championId && playoff.status !== PoolPlayoffStatus.Finished) {
      await this.playoffModel
        .updateOne({ _id: playoff._id }, { $set: { status: PoolPlayoffStatus.Finished } })
        .exec();
      playoff.status = PoolPlayoffStatus.Finished;
    }
    return rounds;
  }
}
