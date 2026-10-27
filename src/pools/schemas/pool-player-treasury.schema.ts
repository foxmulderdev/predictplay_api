import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import type { HydratedDocument } from 'mongoose';
import { Pool } from './pool.schema.js';
import { User } from '../../users/schemas/user.schema.js';

export type PoolPlayerTreasuryDocument = HydratedDocument<PoolPlayerTreasury>;

@Schema({ timestamps: true, collection: 'poolPlayerTreasuries' })
export class PoolPlayerTreasury {
  @Prop({ type: Types.ObjectId, ref: Pool.name, required: true, index: true })
  poolId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: User.name, required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ type: Number, required: true, min: 0, default: 0 })
  paidAmount: number;

  @Prop({ type: Number, min: 0 })
  prepaidRoundsCount?: number;

  @Prop({ type: String, maxlength: 500, trim: true })
  notes?: string;

  @Prop({ type: Types.ObjectId, ref: User.name, required: true })
  updatedBy: Types.ObjectId;

  createdAt: Date;
  updatedAt: Date;
}

export const PoolPlayerTreasurySchema = SchemaFactory.createForClass(PoolPlayerTreasury);
PoolPlayerTreasurySchema.index({ poolId: 1, userId: 1 }, { unique: true });
