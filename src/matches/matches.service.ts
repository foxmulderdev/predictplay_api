import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { type Connection, Model } from 'mongoose';
import { PredictionsService } from '../predictions/predictions.service.js';
import { toObjectId, rethrowDuplicate } from '../common/catalog.utils.js';
import { RoundsService } from '../rounds/rounds.service.js';
import { SeasonsService } from '../seasons/seasons.service.js';
import { TeamsService } from '../teams/teams.service.js';
import { CreateMatchDto } from './dto/create-match.dto.js';
import { UpdateMatchDto } from './dto/update-match.dto.js';
import { UpdateMatchResultDto } from './dto/update-match-result.dto.js';
import { Match, MatchStatus, toPublicMatch } from './schemas/match.schema.js';
import { MatchOutcome } from '../common/match-outcome.js';

@Injectable()
export class MatchesService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(Match.name) private readonly items: Model<Match>,
    private readonly predictions: PredictionsService,
    private readonly rounds: RoundsService,
    private readonly seasons: SeasonsService,
    private readonly teams: TeamsService,
  ) {}

  async create(roundId: string, dto: CreateMatchDto) {
    const round = await this.rounds.requireOne(roundId);
    const homeTeamId = toObjectId(dto.homeTeamId);
    const awayTeamId = toObjectId(dto.awayTeamId);
    if (homeTeamId.equals(awayTeamId)) {
      throw new BadRequestException('Los equipos deben ser distintos');
    }
    await Promise.all([
      this.seasons.requireOne(round.seasonId.toString()),
      this.teams.requireOne(dto.homeTeamId),
      this.teams.requireOne(dto.awayTeamId),
      this.seasons.requireTeams(round.seasonId, [homeTeamId, awayTeamId]),
    ]);
    try {
      const item = await this.items.create({
        seasonId: round.seasonId,
        roundId: round._id,
        homeTeamId,
        awayTeamId,
        kickoffAt: new Date(dto.kickoffAt),
      });
      return toPublicMatch(item);
    } catch (error: unknown) {
      rethrowDuplicate(error);
    }
  }

  async findAll(roundId: string) {
    const parent = await this.rounds.requireOne(roundId);
    const items = await this.items.find({ roundId: parent._id }).sort({ kickoffAt: 1, _id: 1 }).exec();
    return items.map(toPublicMatch);
  }

  async initializeStartedMatches() {
    const result = await this.items.updateMany({
      kickoffAt: { $type: 'date', $lte: new Date() },
      $or: [
        { status: MatchStatus.Scheduled },
        { status: MatchStatus.InProgress, $or: [{ homeScore: null }, { awayScore: null }] },
      ],
    }, [{ $set: {
      status: MatchStatus.InProgress,
      homeScore: { $ifNull: ['$homeScore', 0] },
      awayScore: { $ifNull: ['$awayScore', 0] },
    } }], { updatePipeline: true }).exec();
    return { updated: result.modifiedCount };
  }

  async findOne(id: string) {
    return toPublicMatch(await this.requireOne(id));
  }

  async update(id: string, dto: UpdateMatchDto) {
    const item = await this.requireOne(id);
    const homeTeamId = dto.homeTeamId ? toObjectId(dto.homeTeamId) : item.homeTeamId;
    const awayTeamId = dto.awayTeamId ? toObjectId(dto.awayTeamId) : item.awayTeamId;
    if (homeTeamId.equals(awayTeamId)) {
      throw new BadRequestException('Los equipos deben ser distintos');
    }
    await Promise.all([
      this.teams.requireOne(homeTeamId.toString()),
      this.teams.requireOne(awayTeamId.toString()),
      this.seasons.requireTeams(item.seasonId, [homeTeamId, awayTeamId]),
    ]);
    const updated = await this.items.findByIdAndUpdate(
      item._id,
      { $set: {
        homeTeamId,
        awayTeamId,
        ...(dto.kickoffAt !== undefined ? { kickoffAt: new Date(dto.kickoffAt) } : {}),
      } },
      { new: true, runValidators: true },
    ).exec();
    if (!updated) throw new NotFoundException('Match no encontrado');
    return toPublicMatch(updated);
  }

  async updateStatus(id: string, status: MatchStatus) {
    const item = await this.requireOne(id);
    if (
      status === MatchStatus.Finished &&
      (item.homeScore == null || item.awayScore == null || !item.result)
    ) {
      throw new ConflictException('Registra el resultado antes de finalizar el partido.');
    }
    const updated = await this.items.findByIdAndUpdate(
      item._id,
      { $set: { status } },
      { new: true, runValidators: true },
    ).exec();
    if (!updated) throw new NotFoundException('Match no encontrado');
    return toPublicMatch(updated);
  }

  async requireOne(id: string) {
    const item = await this.items.findById(toObjectId(id)).exec();
    if (!item) throw new NotFoundException('Match no encontrado');
    return item;
  }

  async updateResult(id: string, dto: UpdateMatchResultDto) {
    const { homeScore, awayScore } = dto;
    const result = homeScore > awayScore
      ? MatchOutcome.Home
      : homeScore === awayScore ? MatchOutcome.Draw : MatchOutcome.Away;
    const matchId = toObjectId(id);
    return this.connection.transaction(async (session) => {
      const item = await this.items.findByIdAndUpdate(
        matchId,
        { $set: { homeScore, awayScore, status: MatchStatus.Finished, result } },
        { new: true, runValidators: true, session },
      ).exec();
      if (!item) throw new NotFoundException('Match no encontrado');
      await this.predictions.evaluateMatch(item._id, result, session);
      return toPublicMatch(item);
    });
  }

  async resetResult(id: string) {
    const matchId = toObjectId(id);
    return this.connection.transaction(async (session) => {
      const item = await this.items.findByIdAndUpdate(
        matchId,
        { $set: { status: MatchStatus.Scheduled }, $unset: { homeScore: 1, awayScore: 1, result: 1 } },
        { returnDocument: 'after', runValidators: true, session },
      ).exec();
      if (!item) throw new NotFoundException('Match no encontrado');
      await this.predictions.resetMatchEvaluation(item._id, session);
      return toPublicMatch(item);
    });
  }
}

