import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isObjectIdOrHexString, Model, Types } from 'mongoose';
import { Pool } from './schemas/pool.schema.js';
import type { PoolDocument } from './schemas/pool.schema.js';
import { PoolRound } from './schemas/pool-round.schema.js';
import { PoolRoundTreasury } from './schemas/pool-round-treasury.schema.js';
import { PoolPlayerTreasury } from './schemas/pool-player-treasury.schema.js';
import { PoolMember } from './schemas/pool-member.schema.js';
import { Round } from '../rounds/schemas/round.schema.js';
import { Match, MatchStatus } from '../matches/schemas/match.schema.js';
import { Prediction } from '../predictions/schemas/prediction.schema.js';
import { GroupMember, GroupRole } from '../groups/schemas/group-member.schema.js';
import { User } from '../users/schemas/user.schema.js';
import { UserRole } from '../users/user-role.enum.js';
import type { toPublicUser } from '../users/schemas/user.schema.js';
import { UpdatePoolTreasuryDto } from './dto/update-pool-treasury.dto.js';
import { UpdatePlayerTreasuryDto } from './dto/update-player-treasury.dto.js';

export const DEFAULT_ENTRY_FEE = 20;

export type SettlementStatus = 'pendiente' | 'provisional' | 'definitivo';

export interface PlayerTreasuryResult {
  userId: string;
  name: string;
  email?: string;
  roundsPlayed: number;
  totalContributed: number;
  roundsWon: number;
  totalWon: number;
  paidAmount: number;
  prepaidRoundsCount?: number;
  notes?: string;
  netBalance: number;
  isCustom: boolean;
}

export interface TreasuryWinner {
  userId: string;
  name: string;
  points: number;
  correctPredictions: number;
  payout: number;
}

export interface TreasuryParticipant {
  userId: string;
  name: string;
  email?: string;
  points: number;
  correctPredictions: number;
  totalPredictions: number;
  hasPaid: boolean;
}

export interface RoundTreasuryResult {
  poolId: string;
  poolName: string;
  roundId: string;
  roundNumber: number;
  roundName: string;
  participantsCount: number;
  paidCount: number;
  paidUserIds: string[];
  entryFee: number;
  estimatedBank: number;
  realBank: number | null;
  distributableBank: number;
  totalDistributed: number;
  remainder: number;
  winnersCount: number;
  maxPoints: number;
  status: SettlementStatus;
  isSettled: boolean;
  settledAt: Date | null;
  updatedAt: Date | null;
  notes: string;
  winners: TreasuryWinner[];
  participants: TreasuryParticipant[];
}

@Injectable()
export class PoolTreasuryService {
  constructor(
    @InjectModel(Pool.name) private readonly pools: Model<Pool>,
    @InjectModel(PoolMember.name) private readonly poolMembers: Model<PoolMember>,
    @InjectModel(PoolRound.name) private readonly poolRounds: Model<PoolRound>,
    @InjectModel(PoolRoundTreasury.name)
    private readonly treasuries: Model<PoolRoundTreasury>,
    @InjectModel(PoolPlayerTreasury.name)
    private readonly playerTreasuries: Model<PoolPlayerTreasury>,
    @InjectModel(Round.name) private readonly rounds: Model<Round>,
    @InjectModel(Match.name) private readonly matches: Model<Match>,
    @InjectModel(Prediction.name) private readonly predictions: Model<Prediction>,
    @InjectModel(GroupMember.name) private readonly groupMembers: Model<GroupMember>,
    @InjectModel(User.name) private readonly users: Model<User>,
  ) {}

  /**
   * Valida permisos: Administrador de PredictPlay o Propietario de la quiniela/grupo.
   */
  async assertCanManage(
    user: ReturnType<typeof toPublicUser>,
    poolId: string,
  ): Promise<PoolDocument> {
    if (!isObjectIdOrHexString(poolId)) {
      throw new NotFoundException('Quiniela no encontrada');
    }
    const pool = await this.pools.findById(new Types.ObjectId(poolId)).exec();
    if (!pool) {
      throw new NotFoundException('Quiniela no encontrada');
    }

    if (user.role === UserRole.Admin) {
      return pool;
    }

    if (pool.createdBy.toString() === user.id) {
      return pool;
    }

    const membership = await this.groupMembers
      .findOne({
        groupId: pool.groupId,
        userId: new Types.ObjectId(user.id),
      })
      .exec();

    if (membership && membership.role === GroupRole.Owner) {
      return pool;
    }

    throw new ForbiddenException(
      'Acceso denegado: únicamente administradores o propietarios de la quiniela pueden gestionar el banco y las ganancias.',
    );
  }

  /**
   * Obtiene la lista de quinielas que el usuario tiene autorización de administrar.
   */
  async getManageablePools(user: ReturnType<typeof toPublicUser>) {
    if (user.role === UserRole.Admin) {
      const allPools = await this.pools
        .find()
        .sort({ createdAt: -1 })
        .select('_id name groupId status createdBy createdAt')
        .exec();
      return allPools.map((p) => ({
        id: p._id.toString(),
        name: p.name,
        groupId: p.groupId.toString(),
        status: p.status,
      }));
    }

    const ownedGroups = await this.groupMembers
      .find({
        userId: new Types.ObjectId(user.id),
        role: GroupRole.Owner,
      })
      .select('groupId')
      .exec();
    const ownedGroupIds = ownedGroups.map((g) => g.groupId);

    const userPools = await this.pools
      .find({
        $or: [
          { createdBy: new Types.ObjectId(user.id) },
          { groupId: { $in: ownedGroupIds } },
        ],
      })
      .sort({ createdAt: -1 })
      .select('_id name groupId status createdBy createdAt')
      .exec();

    return userPools.map((p) => ({
      id: p._id.toString(),
      name: p.name,
      groupId: p.groupId.toString(),
      status: p.status,
    }));
  }

  /**
   * Consulta el resumen de tesorería y reparto de todas las jornadas de una quiniela.
   */
  async getPoolTreasury(
    user: ReturnType<typeof toPublicUser>,
    poolId: string,
  ): Promise<RoundTreasuryResult[]> {
    const pool = await this.assertCanManage(user, poolId);

    const links = await this.poolRounds
      .find({ poolId: pool._id })
      .select('roundId')
      .exec();
    const roundIds = links.map((l) => l.roundId);

    const rounds = await this.rounds
      .find({ _id: { $in: roundIds } })
      .sort({ number: 1, _id: 1 })
      .exec();

    const results: RoundTreasuryResult[] = [];
    for (const round of rounds) {
      const summary = await this.calculateRoundTreasury(pool, round);
      results.push(summary);
    }

    return results;
  }

  /**
   * Consulta el detalle y ganadores de una jornada específica.
   */
  async getRoundTreasury(
    user: ReturnType<typeof toPublicUser>,
    poolId: string,
    roundId: string,
  ): Promise<RoundTreasuryResult> {
    const pool = await this.assertCanManage(user, poolId);
    if (!isObjectIdOrHexString(roundId)) {
      throw new NotFoundException('Jornada no encontrada');
    }
    const round = await this.rounds.findById(new Types.ObjectId(roundId)).exec();
    if (!round) {
      throw new NotFoundException('Jornada no encontrada');
    }

    const isEnabled = await this.poolRounds.exists({
      poolId: pool._id,
      roundId: round._id,
    });
    if (!isEnabled) {
      throw new BadRequestException('La jornada no está habilitada en esta quiniela');
    }

    return this.calculateRoundTreasury(pool, round);
  }

  /**
   * Modifica o registra el banco real, cuota de entrada o usuarios pagados.
   */
  async updateRoundTreasury(
    user: ReturnType<typeof toPublicUser>,
    poolId: string,
    roundId: string,
    dto: UpdatePoolTreasuryDto,
  ): Promise<RoundTreasuryResult> {
    const pool = await this.assertCanManage(user, poolId);
    if (!isObjectIdOrHexString(roundId)) {
      throw new NotFoundException('Jornada no encontrada');
    }
    const round = await this.rounds.findById(new Types.ObjectId(roundId)).exec();
    if (!round) {
      throw new NotFoundException('Jornada no encontrada');
    }

    const isEnabled = await this.poolRounds.exists({
      poolId: pool._id,
      roundId: round._id,
    });
    if (!isEnabled) {
      throw new BadRequestException('La jornada no está habilitada en esta quiniela');
    }

    const updateFields: Record<string, any> = {
      updatedBy: new Types.ObjectId(user.id),
    };

    if (dto.realBank !== undefined) {
      updateFields.realBank = dto.realBank;
    }
    if (dto.entryFee !== undefined) {
      updateFields.entryFee = dto.entryFee;
    }
    if (dto.notes !== undefined) {
      updateFields.notes = dto.notes;
    }
    if (dto.isSettled !== undefined) {
      updateFields.isSettled = dto.isSettled;
      updateFields.settledAt = dto.isSettled ? new Date() : undefined;
    }
    if (dto.paidUserIds !== undefined) {
      updateFields.paidUserIds = dto.paidUserIds
        .filter((id) => isObjectIdOrHexString(id))
        .map((id) => new Types.ObjectId(id));
    }

    await this.treasuries.findOneAndUpdate(
      { poolId: pool._id, roundId: round._id },
      { $set: updateFields },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );

    return this.calculateRoundTreasury(pool, round);
  }

  /**
   * Obtiene el balance financiero individual de todos los jugadores de la quiniela.
   */
  async getPoolPlayersTreasury(
    user: ReturnType<typeof toPublicUser>,
    poolId: string,
  ): Promise<PlayerTreasuryResult[]> {
    const pool = await this.assertCanManage(user, poolId);

    const roundTreasuries = await this.getPoolTreasury(user, poolId);

    // Mapeo acumulado de participaciones y ganancias
    const map = new Map<
      string,
      {
        userId: string;
        name: string;
        email?: string;
        roundsPlayed: number;
        totalContributed: number;
        roundsWon: number;
        totalWon: number;
        autoPaid: number;
      }
    >();

    for (const rt of roundTreasuries) {
      if (rt.status === 'pendiente') continue;

      for (const p of rt.participants) {
        if (p.totalPredictions === 0) continue;
        const existing = map.get(p.userId) ?? {
          userId: p.userId,
          name: p.name,
          email: p.email,
          roundsPlayed: 0,
          totalContributed: 0,
          roundsWon: 0,
          totalWon: 0,
          autoPaid: 0,
        };

        existing.roundsPlayed += 1;
        existing.totalContributed += rt.entryFee;
        if (p.hasPaid) {
          existing.autoPaid += rt.entryFee;
        }
        map.set(p.userId, existing);
      }

      for (const w of rt.winners) {
        if (w.payout <= 0) continue;
        const existing = map.get(w.userId) ?? {
          userId: w.userId,
          name: w.name,
          roundsPlayed: 0,
          totalContributed: 0,
          roundsWon: 0,
          totalWon: 0,
          autoPaid: 0,
        };

        existing.roundsWon += 1;
        existing.totalWon = Number((existing.totalWon + w.payout).toFixed(2));
        map.set(w.userId, existing);
      }
    }

    // Consultar registros personalizados guardados en la BD
    const customRecords = await this.playerTreasuries
      .find({ poolId: pool._id })
      .exec();
    const customMap = new Map<string, PoolPlayerTreasury>(
      customRecords.map((r) => [r.userId.toString(), r]),
    );

    // Incluir usuarios que tienen pago registrado pero aún no tienen pronósticos
    for (const record of customRecords) {
      const uid = record.userId.toString();
      if (!map.has(uid)) {
        const u = await this.users.findById(record.userId).select('name email').exec();
        map.set(uid, {
          userId: uid,
          name: u?.name || 'Participante',
          email: u?.email,
          roundsPlayed: 0,
          totalContributed: 0,
          roundsWon: 0,
          totalWon: 0,
          autoPaid: 0,
        });
      }
    }

    const results: PlayerTreasuryResult[] = Array.from(map.values()).map((p) => {
      const custom = customMap.get(p.userId);
      const isCustom = custom != null;
      const paidAmount = custom != null ? custom.paidAmount : p.autoPaid;
      const prepaidRoundsCount = custom?.prepaidRoundsCount;
      const notes = custom?.notes || '';
      const netBalance = Number((paidAmount + p.totalWon - p.totalContributed).toFixed(2));

      return {
        userId: p.userId,
        name: p.name,
        email: p.email,
        roundsPlayed: p.roundsPlayed,
        totalContributed: p.totalContributed,
        roundsWon: p.roundsWon,
        totalWon: p.totalWon,
        paidAmount,
        prepaidRoundsCount,
        notes,
        netBalance,
        isCustom,
      };
    });

    results.sort(
      (a, b) =>
        b.netBalance - a.netBalance ||
        b.roundsWon - a.roundsWon ||
        a.name.localeCompare(b.name),
    );

    return results;
  }

  /**
   * Actualiza el registro de pago / abono manual de un jugador para la quiniela.
   */
  async updatePlayerTreasury(
    user: ReturnType<typeof toPublicUser>,
    poolId: string,
    targetUserId: string,
    dto: UpdatePlayerTreasuryDto,
  ): Promise<PlayerTreasuryResult> {
    const pool = await this.assertCanManage(user, poolId);
    if (!isObjectIdOrHexString(targetUserId)) {
      throw new NotFoundException('Usuario no encontrado');
    }

    const targetObjectId = new Types.ObjectId(targetUserId);

    await this.playerTreasuries.findOneAndUpdate(
      { poolId: pool._id, userId: targetObjectId },
      {
        $set: {
          paidAmount: dto.paidAmount,
          prepaidRoundsCount: dto.prepaidRoundsCount,
          notes: dto.notes?.trim() || '',
          updatedBy: new Types.ObjectId(user.id),
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );

    const all = await this.getPoolPlayersTreasury(user, poolId);
    const found = all.find((p) => p.userId === targetUserId);
    if (!found) {
      const u = await this.users.findById(targetObjectId).select('name email').exec();
      return {
        userId: targetUserId,
        name: u?.name || 'Participante',
        email: u?.email,
        roundsPlayed: 0,
        totalContributed: 0,
        roundsWon: 0,
        totalWon: 0,
        paidAmount: dto.paidAmount,
        prepaidRoundsCount: dto.prepaidRoundsCount,
        notes: dto.notes?.trim() || '',
        netBalance: dto.paidAmount,
        isCustom: true,
      };
    }
    return found;
  }

  /**
   * Realiza el cálculo dinámico y determinista del banco y distribución de ganancias.
   */
  private async calculateRoundTreasury(
    pool: PoolDocument,
    round: Round,
  ): Promise<RoundTreasuryResult> {
    const roundObjectId = (round as any)._id as Types.ObjectId;

    // Obtener configuración guardada si existe
    const savedTreasury = await this.treasuries
      .findOne({ poolId: pool._id, roundId: roundObjectId })
      .exec();

    const entryFee = savedTreasury?.entryFee ?? DEFAULT_ENTRY_FEE;
    const savedPaidUserIds = (savedTreasury?.paidUserIds ?? []).map((id) => id.toString());
    const paidSet = new Set(savedPaidUserIds);

    // Partidos de la jornada
    const matches = await this.matches
      .find({ roundId: roundObjectId, seasonId: pool.seasonId })
      .exec();

    // Determinar estado de la jornada
    let status: SettlementStatus = 'pendiente';
    if (matches.length > 0) {
      const allFinished = matches.every(
        (m) =>
          m.status === MatchStatus.Finished ||
          m.status === MatchStatus.Cancelled ||
          m.status === MatchStatus.Postponed,
      );
      const someStarted = matches.some(
        (m) =>
          m.status === MatchStatus.InProgress ||
          m.status === MatchStatus.Finished,
      );

      if (allFinished) {
        status = 'definitivo';
      } else if (someStarted) {
        status = 'provisional';
      } else {
        status = 'pendiente';
      }
    }

    const matchIds = matches.map((m) => m._id);

    // Obtener miembros de la quiniela
    const poolMembers = await this.poolMembers
      .find({ poolId: pool._id })
      .populate<{ userId: User }>('userId', '_id name email')
      .exec();

    // Obtener pronósticos de los participantes para esta jornada y quiniela
    const predictions = matchIds.length
      ? await this.predictions
          .find({
            poolId: pool._id,
            matchId: { $in: matchIds },
          })
          .populate<{ userId: User }>('userId', '_id name email')
          .exec()
      : [];

    // Mapear participantes
    const participantsMap = new Map<string, TreasuryParticipant>();

    for (const member of poolMembers) {
      if (!member.userId) continue;
      const uid = (member.userId as any)._id.toString();
      participantsMap.set(uid, {
        userId: uid,
        name: (member.userId as User).name || 'Participante',
        email: (member.userId as User).email,
        points: 0,
        correctPredictions: 0,
        totalPredictions: 0,
        hasPaid: paidSet.has(uid),
      });
    }

    for (const pred of predictions) {
      if (!pred.userId) continue;
      const uid = (pred.userId as any)._id.toString();
      const existing = participantsMap.get(uid) ?? {
        userId: uid,
        name: (pred.userId as User).name || 'Participante',
        email: (pred.userId as User).email,
        points: 0,
        correctPredictions: 0,
        totalPredictions: 0,
        hasPaid: paidSet.has(uid),
      };

      existing.totalPredictions += 1;
      if (pred.points != null && Number.isFinite(pred.points)) {
        existing.points += pred.points;
      }
      if (pred.isCorrect) {
        existing.correctPredictions += 1;
      }

      participantsMap.set(uid, existing);
    }

    const allParticipants: TreasuryParticipant[] = Array.from(participantsMap.values());

    // Considerar únicamente a los usuarios que participaron con pronósticos en la jornada
    const actualParticipants: TreasuryParticipant[] = allParticipants.filter(
      (p: TreasuryParticipant) => p.totalPredictions > 0,
    );
    const participantsCount = actualParticipants.length;
    const paidCount = actualParticipants.filter((p: TreasuryParticipant) => p.hasPaid).length;

    const estimatedBank = Number((participantsCount * entryFee).toFixed(2));
    const paidBank = Number((paidCount * entryFee).toFixed(2));

    // Si hay banco real guardado manualmente se respeta; si hay usuarios marcados como pagados, se calcula automáticamente
    const effectiveRealBank =
      savedTreasury?.realBank != null
        ? Number(savedTreasury.realBank.toFixed(2))
        : savedPaidUserIds.length > 0
          ? paidBank
          : null;

    const distributableBank =
      status === 'pendiente'
        ? (effectiveRealBank != null ? effectiveRealBank : 0)
        : (effectiveRealBank != null ? effectiveRealBank : estimatedBank);

    // Determinar ganadores si hay participantes y la jornada ha comenzado
    const candidatesForWinning: TreasuryParticipant[] = actualParticipants;
    candidatesForWinning.sort((a: TreasuryParticipant, b: TreasuryParticipant) => {
      if (b.points !== a.points) return b.points - a.points;
      if (b.correctPredictions !== a.correctPredictions)
        return b.correctPredictions - a.correctPredictions;
      return a.name.localeCompare(b.name);
    });

    let maxPoints = 0;
    let winners: TreasuryParticipant[] = [];

    if (candidatesForWinning.length > 0 && status !== 'pendiente') {
      maxPoints = candidatesForWinning[0].points;
      winners = candidatesForWinning.filter((p: TreasuryParticipant) => p.points === maxPoints);
    }

    // Distribución monetaria exacta con manejo de fracciones de centavo
    const winnersCount = winners.length;
    let calculatedWinners: TreasuryWinner[] = [];
    let totalDistributed = 0;
    let remainder = distributableBank;

    if (winnersCount > 0 && distributableBank > 0 && status !== 'pendiente') {
      const totalCents = Math.round(distributableBank * 100);
      const baseCents = Math.floor(totalCents / winnersCount);
      const remainderCents = totalCents % winnersCount;

      // Orden determinista para asignación equitativa de centavos sobrantes
      const deterministicOrder = [...winners].sort(
        (a: TreasuryParticipant, b: TreasuryParticipant) =>
          a.name.localeCompare(b.name) || a.userId.localeCompare(b.userId),
      );

      calculatedWinners = deterministicOrder.map((winner: TreasuryParticipant, idx: number) => {
        const extraCent = idx < remainderCents ? 1 : 0;
        const payoutCents = baseCents + extraCent;
        const payout = Number((payoutCents / 100).toFixed(2));
        return {
          userId: winner.userId,
          name: winner.name,
          points: winner.points,
          correctPredictions: winner.correctPredictions,
          payout,
        };
      });

      totalDistributed = Number(
        calculatedWinners.reduce((acc, curr) => acc + curr.payout, 0).toFixed(2),
      );
      remainder = Number((distributableBank - totalDistributed).toFixed(2));
    } else if (winnersCount > 0) {
      calculatedWinners = winners.map((w: TreasuryParticipant) => ({
        userId: w.userId,
        name: w.name,
        points: w.points,
        correctPredictions: w.correctPredictions,
        payout: 0,
      }));
    }

    return {
      poolId: pool._id.toString(),
      poolName: pool.name,
      roundId: roundObjectId.toString(),
      roundNumber: round.number,
      roundName: round.name,
      participantsCount,
      paidCount,
      paidUserIds: savedPaidUserIds,
      entryFee,
      estimatedBank,
      realBank: effectiveRealBank,
      distributableBank,
      totalDistributed,
      remainder,
      winnersCount,
      maxPoints,
      status,
      isSettled: savedTreasury?.isSettled ?? false,
      settledAt: savedTreasury?.settledAt ?? null,
      updatedAt: savedTreasury?.updatedAt ?? null,
      notes: savedTreasury?.notes ?? '',
      winners: calculatedWinners,
      participants: actualParticipants.sort((a: TreasuryParticipant, b: TreasuryParticipant) => {
        if (b.hasPaid !== a.hasPaid) return b.hasPaid ? -1 : 1;
        if (b.points !== a.points) return b.points - a.points;
        return a.name.localeCompare(b.name);
      }),
    };
  }
}
