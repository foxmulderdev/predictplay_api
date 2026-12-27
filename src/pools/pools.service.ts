import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { type Connection, isObjectIdOrHexString, Model, Types } from 'mongoose';
import { GroupsService } from '../groups/groups.service.js';
import { SeasonsService } from '../seasons/seasons.service.js';
import { User } from '../users/schemas/user.schema.js';
import { CreatePoolDto } from './dto/create-pool.dto.js';
import { Pool, PoolStatus, toPublicPool } from './schemas/pool.schema.js';
import type { PoolDocument } from './schemas/pool.schema.js';
import { PoolMember } from './schemas/pool-member.schema.js';
import { Prediction } from '../predictions/schemas/prediction.schema.js';
import { Round, RoundStatus } from '../rounds/schemas/round.schema.js';
import { Match } from '../matches/schemas/match.schema.js';
import { PoolRound } from './schemas/pool-round.schema.js';
import { GroupRole } from '../groups/schemas/group-member.schema.js';
import { getRoundLocks } from '../rounds/round-lock.utils.js';

@Injectable()
export class PoolsService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(Pool.name) private readonly pools: Model<Pool>,
    @InjectModel(PoolMember.name) private readonly members: Model<PoolMember>,
    @InjectModel(Prediction.name) private readonly predictions: Model<Prediction>,
    @InjectModel(Round.name) private readonly rounds: Model<Round>,
    @InjectModel(Match.name) private readonly matches: Model<Match>,
    @InjectModel(PoolRound.name) private readonly poolRounds: Model<PoolRound>,
    private readonly groups: GroupsService,
    private readonly seasons: SeasonsService,
  ) {}

  async create(userId: string, groupId: string, dto: CreatePoolDto) {
    await this.groups.requireMembership(userId, groupId);
    await this.seasons.requireOne(dto.seasonId);
    const seasonId = new Types.ObjectId(dto.seasonId);
    const roundIds = dto.roundIds.map((id) => {
      if (!isObjectIdOrHexString(id)) throw new BadRequestException('roundIds contiene un ObjectId inválido');
      return new Types.ObjectId(id);
    });
    const rounds = await this.rounds.find({ _id: { $in: roundIds }, seasonId }).select('_id').exec();
    if (rounds.length !== roundIds.length) {
      throw new BadRequestException('Todas las jornadas deben existir y pertenecer a la temporada seleccionada');
    }
    // AuthGuard validates userId; requireMembership validates groupId.
    const userObjectId = new Types.ObjectId(userId);
    return this.connection.transaction(async (session) => {
      const [pool] = await this.pools.create(
        [
          {
            name: dto.name,
            description: dto.description,
            groupId: new Types.ObjectId(groupId),
            seasonId,
            createdBy: userObjectId,
          },
        ],
        { session },
      );
      await this.members.create(
        [{ poolId: pool._id, userId: userObjectId }],
        { session },
      );
      await this.poolRounds.create(
        roundIds.map((roundId) => ({ poolId: pool._id, roundId })),
        { session, ordered: true },
      );
      return { ...toPublicPool(pool), memberCount: 1, isParticipant: true };
    });
  }

  async findByGroup(userId: string, groupId: string) {
    await this.groups.requireMembership(userId, groupId);
    const pools = await this.pools
      .find({ groupId: new Types.ObjectId(groupId) })
      .sort({ createdAt: -1 })
      .exec();
    if (!pools.length) return [];
    const [items, links] = await Promise.all([
      this.withParticipation(pools, userId),
      this.poolRounds.find({ poolId: { $in: pools.map(pool => pool._id) } })
        .select('poolId roundId').lean().exec(),
    ]);
    const rounds = await this.rounds.find({ _id: { $in: links.map(link => link.roundId) } })
      .select('status number').lean().exec();
    const byId = new Map(rounds.map(round => [String(round._id), round]));
    const byPool = new Map<string, typeof rounds>();
    for (const link of links) {
      const round = byId.get(String(link.roundId));
      if (!round) continue;
      const id = String(link.poolId);
      const list = byPool.get(id) ?? [];
      list.push(round);
      byPool.set(id, list);
    }
    return items.map(item => {
      const selected = byPool.get(item.id) ?? [];
      selected.sort((a, b) => a.number - b.number);
      const current = selected.find(round => round.status === RoundStatus.Active)
        ?? selected.find(round => round.status === RoundStatus.Scheduled);
      return {
        ...item,
        roundCount: selected.length,
        completedRounds: selected.filter(round => round.status === RoundStatus.Finished).length,
        currentRoundId: current ? String(current._id) : undefined,
      };
    });
  }

  async findOne(userId: string, poolId: string) {
    const { pool, role } = await this.requireGroupMembershipWithRole(userId, poolId);
    const [result] = await this.withParticipation([pool], userId);
    return { ...result, currentUserRole: role };
  }

  async join(userId: string, poolId: string) {
    const pool = await this.requireGroupMembership(userId, poolId);
    this.ensureActive(pool);
    try {
      await this.members.create({
        poolId: pool._id,
        userId: new Types.ObjectId(userId),
      });
    } catch (error: unknown) {
      if (error instanceof Error && 'code' in error && error.code === 11000) {
        throw new ConflictException('Ya participas en esta quiniela');
      }
      throw error;
    }
    const [result] = await this.withParticipation([pool], userId);
    return result;
  }

  async findMembers(userId: string, poolId: string) {
    const pool = await this.requireGroupMembership(userId, poolId);
    const members = await this.members
      .find({ poolId: pool._id })
      .select('userId joinedAt')
      .populate<{
        userId: (Pick<User, 'name' | 'email'> & { _id: Types.ObjectId }) | null;
      }>({ path: 'userId', select: '_id name email' })
      .sort({ joinedAt: 1 })
      .exec();
    return members.flatMap((member) =>
      member.userId
        ? [{
            id: member.userId._id.toString(),
            name: member.userId.name,
            email: member.userId.email,
            joinedAt: member.joinedAt,
          }]
        : [],
    );
  }

  async findRounds(userId: string, poolId: string) {
    const pool = await this.requireGroupMembership(userId, poolId);
    const links = await this.poolRounds.find({ poolId: pool._id }).select('roundId').exec();
    const rounds = await this.rounds.find({ seasonId: pool.seasonId, _id: { $in: links.map((link) => link.roundId) } })
      .sort({ number: 1, _id: 1 }).exec();
    const locks = await getRoundLocks(this.matches, rounds.map(round => round._id));
    return rounds.map((round) => ({
      id: round._id.toString(), seasonId: round.seasonId.toString(), number: round.number,
      name: round.name, startDate: round.startDate, endDate: round.endDate, status: round.status,
      ...locks.get(round._id.toString()),
    }));
  }

  async enableRound(userId: string, poolId: string, roundId: string) {
    const pool = await this.requirePoolOwner(userId, poolId);
    this.ensureActive(pool);
    const round = await this.findSeasonRound(pool, roundId);
    try {
      await this.poolRounds.create({ poolId: pool._id, roundId: round._id });
    } catch (error: unknown) {
      if (error instanceof Error && 'code' in error && error.code === 11000) {
        throw new ConflictException('La jornada ya está habilitada para esta quiniela');
      }
      throw error;
    }
    return { enabled: true };
  }

  async disableRound(userId: string, poolId: string, roundId: string) {
    const pool = await this.requirePoolOwner(userId, poolId);
    this.ensureActive(pool);
    const round = await this.findSeasonRound(pool, roundId);
    const link = await this.poolRounds.findOne({ poolId: pool._id, roundId: round._id }).exec();
    if (!link) throw new NotFoundException('La jornada no está habilitada para esta quiniela');
    const matches = await this.matches.find({ seasonId: pool.seasonId, roundId: round._id }).select('_id').exec();
    if (await this.predictions.exists({ poolId: pool._id, matchId: { $in: matches.map((match) => match._id) } })) {
      throw new ConflictException('No se puede quitar la jornada porque ya tiene pronósticos registrados en esta quiniela.');
    }
    await this.poolRounds.deleteOne({ _id: link._id }).exec();
    return { deleted: true };
  }

  async standings(userId: string, poolId: string) {
    const pool = await this.requireGroupMembership(userId, poolId);
    const members = await this.members
      .find({ poolId: pool._id })
      .select('userId')
      .populate<{ userId: (Pick<User, 'name'> & { _id: Types.ObjectId }) | null }>({
        path: 'userId',
        select: '_id name',
      })
      .exec();
    const totals = await this.predictions.aggregate<{
      _id: Types.ObjectId;
      points: number;
      correctPredictions: number;
      incorrectPredictions: number;
      totalPredictions: number;
    }>([
      { $match: { poolId: pool._id } },
      { $group: {
        _id: '$userId',
        points: { $sum: { $ifNull: ['$points', 0] } },
        correctPredictions: { $sum: { $cond: [{ $eq: ['$isCorrect', true] }, 1, 0] } },
        incorrectPredictions: { $sum: { $cond: [{ $eq: ['$isCorrect', false] }, 1, 0] } },
        totalPredictions: { $sum: 1 },
      } },
    ]).exec();
    const byUser = new Map(totals.map((total) => [total._id.toString(), total]));
    const rows = members.flatMap((member) => {
      if (!member.userId) return [];
      const total = byUser.get(member.userId._id.toString());
      return [{
        userId: member.userId._id.toString(),
        name: member.userId.name,
        points: total?.points ?? 0,
        correctPredictions: total?.correctPredictions ?? 0,
        incorrectPredictions: total?.incorrectPredictions ?? 0,
        totalPredictions: total?.totalPredictions ?? 0,
      }];
    });
    rows.sort((a, b) => b.points - a.points || b.correctPredictions - a.correctPredictions || a.name.localeCompare(b.name));
    return rows.map((row, index) => ({ position: index + 1, ...row }));
  }

  async roundStandings(userId: string, poolId: string, roundId: string) {
    const pool = await this.requireGroupMembership(userId, poolId);
    const participantId = new Types.ObjectId(userId);
    if (!await this.members.exists({ poolId: pool._id, userId: participantId })) {
      throw new ForbiddenException('Debes participar en esta quiniela para consultar los pronósticos');
    }
    if (!isObjectIdOrHexString(roundId)) {
      throw new NotFoundException('Jornada no encontrada');
    }
    const roundObjectId = new Types.ObjectId(roundId);
    const round = await this.rounds.findById(roundObjectId).exec();
    if (!round) throw new NotFoundException('Jornada no encontrada');
    if (!round.seasonId.equals(pool.seasonId)) {
      throw new NotFoundException('Jornada no encontrada');
    }
    if (!await this.poolRounds.exists({ poolId: pool._id, roundId: roundObjectId })) {
      throw new NotFoundException('La jornada no está habilitada para esta quiniela');
    }
    const matches = await this.matches.find({
      roundId: roundObjectId,
      seasonId: pool.seasonId,
    }).select('_id').exec();
    const matchIds = matches.map((match) => match._id);
    const locks = await getRoundLocks(this.matches, [roundObjectId]);
    const isLocked = locks.get(roundObjectId.toString())?.isLocked === true;
    const allPredictions = await this.predictions.find({
      poolId: pool._id,
      matchId: { $in: matchIds },
    }).select('userId matchId prediction').lean().exec();
    const selections = new Map<string, Record<string, string>>();
    for (const prediction of allPredictions) {
      const predUserId = prediction.userId.toString();
      const choices = selections.get(predUserId) ?? {};
      const canReveal = isLocked || predUserId === userId;
      choices[prediction.matchId.toString()] = canReveal ? prediction.prediction : 'masked';
      selections.set(predUserId, choices);
    }
    const members = await this.members
      .find({ poolId: pool._id })
      .select('userId')
      .populate<{ userId: (Pick<User, 'name'> & { _id: Types.ObjectId }) | null }>({ path: 'userId', select: '_id name' })
      .exec();
    const totals = matchIds.length === 0 ? [] : await this.predictions.aggregate<{
      _id: Types.ObjectId; points: number; correctPredictions: number;
      incorrectPredictions: number; totalPredictions: number;
    }>([
      { $match: { poolId: pool._id, matchId: { $in: matchIds } } },
      { $group: {
        _id: '$userId',
        points: { $sum: { $ifNull: ['$points', 0] } },
        correctPredictions: { $sum: { $cond: [{ $eq: ['$isCorrect', true] }, 1, 0] } },
        incorrectPredictions: { $sum: { $cond: [{ $eq: ['$isCorrect', false] }, 1, 0] } },
        totalPredictions: { $sum: 1 },
      } },
    ]).exec();
    const byUser = new Map(totals.map((total) => [total._id.toString(), total]));
    const rows = members.flatMap((member) => {
      if (!member.userId) return [];
      const total = byUser.get(member.userId._id.toString());
      if (!total || total.totalPredictions === 0) return [];
      return [{ userId: member.userId._id.toString(), name: member.userId.name,
        predictions: selections.get(member.userId._id.toString()) ?? {},
        points: total?.points ?? 0, correctPredictions: total?.correctPredictions ?? 0,
        incorrectPredictions: total?.incorrectPredictions ?? 0, totalPredictions: total?.totalPredictions ?? 0 }];
    });
    rows.sort((a, b) => b.points - a.points || b.correctPredictions - a.correctPredictions || a.name.localeCompare(b.name));
    return rows.map((row, index) => ({ position: index + 1, ...row }));
  }

  private async requireGroupMembership(userId: string, poolId: string) {
    const { pool } = await this.requireGroupMembershipWithRole(userId, poolId);
    return pool;
  }

  private async requirePoolOwner(userId: string, poolId: string) {
    const pool = await this.requireGroupMembership(userId, poolId);
    const membership = await this.groups.requireMembership(userId, pool.groupId.toString());
    if (membership.role !== GroupRole.Owner) {
      throw new ForbiddenException('Solo el propietario del grupo puede administrar jornadas');
    }
    return pool;
  }

  async updateStatus(userId: string, poolId: string, status: PoolStatus) {
    const pool = await this.requirePoolOwner(userId, poolId);
    pool.status = status;
    await pool.save();
    return toPublicPool(pool);
  }

  private ensureActive(pool: Pool): void {
    if (pool.status === PoolStatus.Finished) {
      throw new ConflictException('La quiniela está finalizada.');
    }
  }

  private async findSeasonRound(pool: PoolDocument, roundId: string) {
    if (!isObjectIdOrHexString(roundId)) throw new NotFoundException('Jornada no encontrada');
    const round = await this.rounds.findById(new Types.ObjectId(roundId)).exec();
    if (!round || !round.seasonId.equals(pool.seasonId)) throw new NotFoundException('Jornada no encontrada');
    return round;
  }

  private async requireGroupMembershipWithRole(userId: string, poolId: string) {
    if (!isObjectIdOrHexString(poolId)) {
      throw new NotFoundException('Quiniela no encontrada');
    }
    const pool = await this.pools.findById(new Types.ObjectId(poolId)).exec();
    if (!pool) throw new NotFoundException('Quiniela no encontrada');
    const membership = await this.groups.requireMembership(userId, pool.groupId.toString());
    return { pool, role: membership.role };
  }

  private async withParticipation(pools: PoolDocument[], userId: string) {
    if (!pools.length) return [];
    const summaries = await this.members
      .aggregate<{
        _id: Types.ObjectId;
        memberCount: number;
        isParticipant: number;
      }>([
        { $match: { poolId: { $in: pools.map((pool) => pool._id) } } },
        {
          $group: {
            _id: '$poolId',
            memberCount: { $sum: 1 },
            isParticipant: {
              $max: {
                $cond: [{ $eq: ['$userId', new Types.ObjectId(userId)] }, 1, 0],
              },
            },
          },
        },
      ])
      .exec();
    const byPool = new Map(
      summaries.map((summary) => [summary._id.toString(), summary]),
    );
    return pools.map((pool) => {
      const summary = byPool.get(pool._id.toString());
      return {
        ...toPublicPool(pool),
        memberCount: summary?.memberCount ?? 0,
        isParticipant: summary?.isParticipant === 1,
      };
    });
  }
}
