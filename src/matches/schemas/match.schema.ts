import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import type { HydratedDocument } from 'mongoose';
import { MatchOutcome } from '../../common/match-outcome.js';

export enum MatchStatus {
  Scheduled = 'scheduled',
  InProgress = 'in_progress',
  Finished = 'finished',
  Postponed = 'postponed',
  Cancelled = 'cancelled',
}

export { MatchOutcome as MatchResult } from '../../common/match-outcome.js';

@Schema({ timestamps: true })
export class Match {
  @Prop({ type: Types.ObjectId, ref: 'Season', required: true })
  seasonId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Round', required: true })
  roundId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Team', required: true })
  homeTeamId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Team', required: true })
  awayTeamId: Types.ObjectId;

  @Prop({ required: true })
  kickoffAt: Date;

  @Prop({ min: 0, validate: Number.isInteger })
  homeScore?: number;

  @Prop({ min: 0, validate: Number.isInteger })
  awayScore?: number;

  @Prop({ type: String, enum: MatchStatus, required: true, default: MatchStatus.Scheduled })
  status: MatchStatus;

  @Prop({ type: String, enum: MatchOutcome })
  result?: MatchOutcome;

  @Prop()
  goalApiFixtureId?: string;

  @Prop()
  goalApiLastSyncAt?: Date;

  @Prop()
  goalApiStatus?: string;

  createdAt: Date;
  updatedAt: Date;
}

export const MatchSchema = SchemaFactory.createForClass(Match);
MatchSchema.index({ roundId: 1, homeTeamId: 1, awayTeamId: 1 }, { unique: true });
MatchSchema.index({ goalApiFixtureId: 1 }, { unique: true, partialFilterExpression: { goalApiFixtureId: { $exists: true } } });

export function toPublicMatch(item: HydratedDocument<Match>) {
  return {
    id: item._id.toString(),
    seasonId: item.seasonId.toString(),
    roundId: item.roundId.toString(),
    homeTeamId: item.homeTeamId.toString(),
    awayTeamId: item.awayTeamId.toString(),
    kickoffAt: item.kickoffAt,
    homeScore: item.homeScore,
    awayScore: item.awayScore,
    status: item.status,
    result: item.result,
    goalApiFixtureId: item.goalApiFixtureId,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}
