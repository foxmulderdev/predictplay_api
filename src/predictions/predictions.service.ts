import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { ClientSession } from 'mongoose';
import { toObjectId } from '../common/catalog.utils.js';
import { Match, MatchStatus } from '../matches/schemas/match.schema.js';
import { MatchOutcome } from '../common/match-outcome.js';
import { Pool } from '../pools/schemas/pool.schema.js';
import { PoolStatus } from '../pools/schemas/pool.schema.js';
import { PoolMember } from '../pools/schemas/pool-member.schema.js';
import { PoolRound } from '../pools/schemas/pool-round.schema.js';
import { getRoundLocks } from '../rounds/round-lock.utils.js';
import { SavePredictionDto } from './dto/save-prediction.dto.js';
import { Prediction, toPublicPrediction } from './schemas/prediction.schema.js';

@Injectable()
export class PredictionsService {
  constructor(
    @InjectModel(Prediction.name) private readonly predictions: Model<Prediction>,
    @InjectModel(Pool.name) private readonly pools: Model<Pool>,
    @InjectModel(PoolMember.name) private readonly members: Model<PoolMember>,
    @InjectModel(Match.name) private readonly matches: Model<Match>,
    @InjectModel(PoolRound.name) private readonly poolRounds: Model<PoolRound>,
  ) {}

  async findMine(userId: string, poolId: string) {
    const filter = { poolId: toObjectId(poolId), userId: toObjectId(userId) };
    await this.requireParticipation(filter.poolId, filter.userId);
    const predictions = await this.predictions.find(filter).sort({ createdAt: 1 }).exec();
    return predictions.map(toPublicPrediction);
  }

  async save(userId: string, poolId: string, matchId: string, dto: SavePredictionDto) {
    const filter = {
      poolId: toObjectId(poolId),
      userId: toObjectId(userId),
      matchId: toObjectId(matchId),
    };
    const pool = await this.requireParticipation(filter.poolId, filter.userId);
    if (pool.status === PoolStatus.Finished) {
      throw new ConflictException('La quiniela está finalizada.');
    }
    const match = await this.matches.findById(filter.matchId).exec();
    if (!match) throw new NotFoundException('Partido no encontrado');
    if (!pool.seasonId || !match.seasonId.equals(pool.seasonId)) {
      throw new BadRequestException('El partido no pertenece a la temporada de esta quiniela');
    }
    if (!await this.poolRounds.exists({ poolId: pool._id, roundId: match.roundId })) {
      throw new ConflictException('La jornada no está habilitada para esta quiniela');
    }
    const locks = await getRoundLocks(this.matches, [match.roundId]);
    if (locks.get(match.roundId.toString())?.isLocked !== false) {
      throw new ConflictException({
        statusCode: 409, code: 'ROUND_LOCKED', message: 'La jornada está bloqueada para pronósticos',
      });
    }
    if (
      match.status === MatchStatus.Finished ||
      match.status === MatchStatus.Cancelled
    ) {
      throw new ConflictException('El pronóstico para este partido está cerrado');
    }
    const prediction = await this.predictions.findOneAndUpdate(
      filter,
      { $set: { prediction: dto.prediction } },
      { upsert: true, returnDocument: 'after', runValidators: true },
    ).exec();
    return toPublicPrediction(prediction);
  }

  async hasMatchPredictions(matchId: Types.ObjectId) {
    return Boolean(await this.predictions.exists({ matchId }));
  }

  async evaluateMatch(matchId: Types.ObjectId, result: MatchOutcome, session: ClientSession) {
    await this.predictions.bulkWrite([
      {
        updateMany: {
          filter: { matchId, prediction: result },
          update: { $set: { isCorrect: true, points: 1 } },
        },
      },
      {
        updateMany: {
          filter: { matchId, prediction: { $ne: result } },
          update: { $set: { isCorrect: false, points: 0 } },
        },
      },
    ], { session });
  }

  async resetMatchEvaluation(matchId: Types.ObjectId, session: ClientSession) {
    await this.predictions.updateMany(
      { matchId },
      { $unset: { points: 1, isCorrect: 1 } },
      { session },
    ).exec();
  }

  private async requireParticipation(poolId: Types.ObjectId, userId: Types.ObjectId) {
    const pool = await this.pools.findById(poolId).exec();
    if (!pool) throw new NotFoundException('Quiniela no encontrada');
    if (!await this.members.exists({ poolId, userId })) {
      throw new ForbiddenException('Debes participar en esta quiniela para acceder a tus pronósticos');
    }
    return pool;
  }
}
