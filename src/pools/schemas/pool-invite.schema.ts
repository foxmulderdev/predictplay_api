import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { User } from '../../users/schemas/user.schema.js';
import { Pool } from './pool.schema.js';

@Schema({ timestamps: true })
export class PoolInvite {
  @Prop({ type: Types.ObjectId, ref: Pool.name, required: true })
  poolId: Types.ObjectId;

  @Prop({ required: true, unique: true })
  token: string;

  @Prop({ type: Types.ObjectId, ref: User.name, required: true })
  createdBy: Types.ObjectId;

  @Prop({ default: true, required: true })
  active: boolean;

  createdAt: Date;
  updatedAt: Date;
}

export const PoolInviteSchema = SchemaFactory.createForClass(PoolInvite);
PoolInviteSchema.index(
  { poolId: 1 },
  { unique: true, partialFilterExpression: { active: true } },
);
