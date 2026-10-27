import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import type { HydratedDocument } from 'mongoose';
import { Pool } from './pool.schema.js';
import { Round } from '../../rounds/schemas/round.schema.js';
import { User } from '../../users/schemas/user.schema.js';

export type PoolRoundTreasuryDocument = HydratedDocument<PoolRoundTreasury>;

@Schema({ timestamps: true, collection: 'poolRoundTreasuries' })
export class PoolRoundTreasury {
  @Prop({ type: Types.ObjectId, ref: Pool.name, required: true, index: true })
  poolId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: Round.name, required: true, index: true })
  roundId: Types.ObjectId;

  @Prop({ type: Number, required: true, default: 20, min: 0 })
  entryFee: number;

  @Prop({ type: Number, min: 0 })
  realBank?: number;

  @Prop({ type: Boolean, default: false })
  isSettled: boolean;

  @Prop({ type: Date })
  settledAt?: Date;

  @Prop({ type: String, maxlength: 500, trim: true })
  notes?: string;

  @Prop({ type: [{ type: Types.ObjectId, ref: User.name }], default: [] })
  paidUserIds: Types.ObjectId[];

  @Prop({ type: Types.ObjectId, ref: User.name, required: true })
  updatedBy: Types.ObjectId;

  createdAt: Date;
  updatedAt: Date;
}

export const PoolRoundTreasurySchema = SchemaFactory.createForClass(PoolRoundTreasury);
PoolRoundTreasurySchema.index({ poolId: 1, roundId: 1 }, { unique: true });
