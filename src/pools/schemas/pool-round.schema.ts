import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { Pool } from './pool.schema.js';
import { Round } from '../../rounds/schemas/round.schema.js';

@Schema({ timestamps: true })
export class PoolRound {
  @Prop({ type: Types.ObjectId, ref: Pool.name, required: true, index: true })
  poolId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: Round.name, required: true, index: true })
  roundId: Types.ObjectId;
}

export const PoolRoundSchema = SchemaFactory.createForClass(PoolRound);
PoolRoundSchema.index({ poolId: 1, roundId: 1 }, { unique: true });
