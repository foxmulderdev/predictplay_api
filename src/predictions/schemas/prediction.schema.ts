import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import type { HydratedDocument } from 'mongoose';
import { MatchOutcome } from '../../common/match-outcome.js';

export { MatchOutcome as PredictionChoice } from '../../common/match-outcome.js';

@Schema({ timestamps: true })
export class Prediction {
  @Prop({ type: Types.ObjectId, ref: 'Pool', required: true })
  poolId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Match', required: true })
  matchId: Types.ObjectId;

  @Prop({ type: String, enum: MatchOutcome, required: true })
  prediction: MatchOutcome;

  @Prop({ min: 0, max: 1, validate: Number.isInteger })
  points?: number;

  @Prop()
  isCorrect?: boolean;

  createdAt: Date;
  updatedAt: Date;
}

export const PredictionSchema = SchemaFactory.createForClass(Prediction);
PredictionSchema.index({ poolId: 1, userId: 1, matchId: 1 }, { unique: true });

export function toPublicPrediction(item: HydratedDocument<Prediction>) {
  return {
    id: item._id.toString(),
    matchId: item.matchId.toString(),
    prediction: item.prediction,
    points: item.points,
    isCorrect: item.isCorrect,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}
