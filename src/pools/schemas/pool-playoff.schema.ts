import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import type { HydratedDocument } from 'mongoose';
import { Pool } from './pool.schema.js';
import { Season } from '../../seasons/schemas/season.schema.js';
import { User } from '../../users/schemas/user.schema.js';

export type PoolPlayoffDocument = HydratedDocument<PoolPlayoff>;

export enum PoolPlayoffStatus {
  Open = 'open',
  Locked = 'locked',
  Finished = 'finished',
}

@Schema({ collection: 'poolPlayoffs', timestamps: true })
export class PoolPlayoff {
  @Prop({ type: Types.ObjectId, ref: Pool.name, required: true, unique: true })
  poolId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: Season.name, required: true, index: true })
  seasonId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: User.name, required: true })
  createdBy: Types.ObjectId;

  @Prop({ type: String, enum: PoolPlayoffStatus, default: PoolPlayoffStatus.Open, required: true })
  status: PoolPlayoffStatus;

  @Prop({ required: true, min: 2, validate: Number.isInteger })
  totalTeams: number;

  @Prop({ required: true, min: 0, default: 0 })
  entryFee: number;

  @Prop({ type: [{ type: Types.ObjectId, ref: 'Round' }], default: [] })
  roundIds: Types.ObjectId[];

  createdAt: Date;
  updatedAt: Date;
}

export const PoolPlayoffSchema = SchemaFactory.createForClass(PoolPlayoff);
