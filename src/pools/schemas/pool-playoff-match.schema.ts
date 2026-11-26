import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import type { HydratedDocument } from 'mongoose';
import { PoolPlayoff } from './pool-playoff.schema.js';
import { Team } from '../../teams/schemas/team.schema.js';
import { MatchStatus } from '../../matches/schemas/match.schema.js';

export type PoolPlayoffMatchDocument = HydratedDocument<PoolPlayoffMatch>;

@Schema({ collection: 'poolPlayoffMatches', timestamps: true })
export class PoolPlayoffMatch {
  @Prop({ type: Types.ObjectId, ref: PoolPlayoff.name, required: true, index: true })
  playoffId: Types.ObjectId;

  @Prop({ required: true, min: 0, validate: Number.isInteger })
  roundIndex: number;

  @Prop({ enum: [1, 2] })
  legNumber?: 1 | 2;

  @Prop({ type: Types.ObjectId, ref: Team.name, required: true })
  homeTeamId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: Team.name, required: true })
  awayTeamId: Types.ObjectId;

  @Prop({ required: true })
  kickoffAt: Date;

  @Prop({ min: 0, validate: Number.isInteger })
  homeScore?: number;

  @Prop({ min: 0, validate: Number.isInteger })
  awayScore?: number;

  @Prop({ type: String, enum: MatchStatus, required: true, default: MatchStatus.Scheduled })
  status: MatchStatus;

  @Prop()
  goalApiFixtureId?: string;

  @Prop({ type: Types.ObjectId, ref: Team.name })
  penaltyWinnerTeamId?: Types.ObjectId;

  createdAt: Date;
  updatedAt: Date;
}

export const PoolPlayoffMatchSchema = SchemaFactory.createForClass(PoolPlayoffMatch);
PoolPlayoffMatchSchema.index(
  { playoffId: 1, goalApiFixtureId: 1 },
  { unique: true, partialFilterExpression: { goalApiFixtureId: { $exists: true, $type: 'string' } } },
);
