import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import type { HydratedDocument } from 'mongoose';
import { Pool } from './pool.schema.js';
import { PoolPlayoff } from './pool-playoff.schema.js';
import { Team } from '../../teams/schemas/team.schema.js';
import { User } from '../../users/schemas/user.schema.js';

export type PoolPlayoffSlotDocument = HydratedDocument<PoolPlayoffSlot>;

@Schema({ collection: 'poolPlayoffSlots', timestamps: true })
export class PoolPlayoffSlot {
  @Prop({ type: Types.ObjectId, ref: PoolPlayoff.name, required: true, index: true })
  playoffId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: Pool.name, required: true, index: true })
  poolId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: Team.name, required: true })
  teamId: Types.ObjectId;

  @Prop({ required: true, min: 1, validate: Number.isInteger })
  seed: number;

  @Prop({ type: Types.ObjectId, ref: User.name, default: null })
  userId: Types.ObjectId | null;

  @Prop()
  drawnAt?: Date;

  @Prop({ required: true, default: false })
  paid: boolean;

  @Prop()
  paidAt?: Date;

  createdAt: Date;
  updatedAt: Date;
}

export const PoolPlayoffSlotSchema = SchemaFactory.createForClass(PoolPlayoffSlot);
PoolPlayoffSlotSchema.index({ playoffId: 1, teamId: 1 }, { unique: true });
PoolPlayoffSlotSchema.index({ playoffId: 1, seed: 1 }, { unique: true });
PoolPlayoffSlotSchema.index(
  { playoffId: 1, userId: 1 },
  { unique: true, partialFilterExpression: { userId: { $type: 'objectId' } } },
);
