import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isObjectIdOrHexString, Model, Types } from 'mongoose';
import { Pool } from './schemas/pool.schema.js';
import type { PoolDocument } from './schemas/pool.schema.js';
import { PoolMember } from './schemas/pool-member.schema.js';
import {
  PoolPlayoff,
  PoolPlayoffStatus,
} from './schemas/pool-playoff.schema.js';
import type { PoolPlayoffDocument } from './schemas/pool-playoff.schema.js';
import { PoolPlayoffSlot } from './schemas/pool-playoff-slot.schema.js';
import type { PoolPlayoffSlotDocument } from './schemas/pool-playoff-slot.schema.js';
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
    @InjectModel(GroupMember.name) private readonly groupMemberModel: Model<GroupMember>,
    @InjectModel(PoolPlayoff.name) private readonly playoffModel: Model<PoolPlayoff>,
    @InjectModel(PoolPlayoffSlot.name) private readonly slotModel: Model<PoolPlayoffSlot>,
    @InjectModel(Team.name) private readonly teamModel: Model<Team>,
    @InjectModel(Round.name) private readonly roundModel: Model<Round>,
    @InjectModel(Match.name) private readonly matchModel: Model<Match>,
    @InjectModel(User.name) private readonly userModel: Model<User>,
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

  private async buildBracket(
    playoff: PoolPlayoffDocument,
    slotViews: PlayoffSlotView[],
  ): Promise<PlayoffBracketRound[]> {
    const matches =
      playoff.roundIds.length > 0
        ? await this.matchModel
            .find({ roundId: { $in: playoff.roundIds } })
            .sort({ kickoffAt: 1 })
            .lean()
            .exec()
        : [];

    const slotBySeed = new Map(slotViews.map((slot) => [slot.seed, slot]));
    const slotByTeamId = new Map(slotViews.map((slot) => [slot.team.id, slot]));

    const seedOrder = this.buildInitialSeedOrder(playoff.totalTeams);
    const rounds: PlayoffBracketRound[] = [];

    let currentParticipants: Array<PlayoffSlotView | null> = seedOrder.map(
      (seed) => slotBySeed.get(seed) ?? null,
    );

    let roundIndex = 0;
    while (currentParticipants.length >= 2) {
      const roundName = this.getRoundLabel(currentParticipants.length, roundIndex);
      const ties: PlayoffBracketTie[] = [];
      const nextParticipants: Array<PlayoffSlotView | null> = [];

      for (let i = 0; i < currentParticipants.length; i += 2) {
        const slotA = currentParticipants[i];
        const slotB = currentParticipants[i + 1];

        const tieMatches =
          slotA && slotB
            ? matches.filter(
                (match) =>
                  match.status !== MatchStatus.Cancelled &&
                  ((match.homeTeamId.toString() === slotA.team.id &&
                    match.awayTeamId.toString() === slotB.team.id) ||
                    (match.homeTeamId.toString() === slotB.team.id &&
                      match.awayTeamId.toString() === slotA.team.id)),
              )
            : [];

        const legs: PlayoffLegMatchView[] = tieMatches.slice(0, 2).map((match) => ({
          id: match._id.toString(),
          roundId: match.roundId.toString(),
          homeTeamId: match.homeTeamId.toString(),
          awayTeamId: match.awayTeamId.toString(),
          kickoffAt: match.kickoffAt,
          homeScore: match.homeScore,
          awayScore: match.awayScore,
          status: match.status,
        }));

        let scoreA = 0;
        let scoreB = 0;
        for (const leg of legs) {
          if (typeof leg.homeScore !== 'number' || typeof leg.awayScore !== 'number') {
            continue;
          }
          if (slotA && leg.homeTeamId === slotA.team.id) {
            scoreA += leg.homeScore;
            scoreB += leg.awayScore;
          } else if (slotA && leg.awayTeamId === slotA.team.id) {
            scoreA += leg.awayScore;
            scoreB += leg.homeScore;
          }
        }

        const twoLegsFinished =
          legs.length === 2 && legs.every((leg) => leg.status === MatchStatus.Finished);

        let winnerTeamId: string | null = null;
        let isTiedOnAggregate = false;
        if (twoLegsFinished && slotA && slotB) {
          if (scoreA > scoreB) {
            winnerTeamId = slotA.team.id;
          } else if (scoreB > scoreA) {
            winnerTeamId = slotB.team.id;
          } else {
            isTiedOnAggregate = true;
          }
        }

        ties.push({
          tieId: `r${roundIndex}-t${i / 2}`,
          roundIndex,
          roundName,
          teamA: slotA
            ? {
                seed: slotA.seed,
                team: slotA.team,
                user: slotA.user,
                aggregateScore: scoreA,
              }
            : null,
          teamB: slotB
            ? {
                seed: slotB.seed,
                team: slotB.team,
                user: slotB.user,
                aggregateScore: scoreB,
              }
            : null,
          legs,
          winnerTeamId,
          isTiedOnAggregate,
        });

        nextParticipants.push(winnerTeamId ? (slotByTeamId.get(winnerTeamId) ?? null) : null);
      }

      rounds.push({
        roundIndex,
        name: roundName,
        ties,
      });

      currentParticipants = nextParticipants;
      roundIndex++;
    }

    return rounds;
  }
}
