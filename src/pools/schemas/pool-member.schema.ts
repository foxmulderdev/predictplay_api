import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { User } from '../../users/schemas/user.schema.js';
import { Pool } from './pool.schema.js';

@Schema({ collection: 'poolMembers' })
export class PoolMember {
  @Prop({ type: Types.ObjectId, ref: Pool.name, required: true })
  poolId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: User.name, required: true })
  userId: Types.ObjectId;

  @Prop({ required: true, default: Date.now })
  joinedAt: Date;
}

export const PoolMemberSchema = SchemaFactory.createForClass(PoolMember);
PoolMemberSchema.index({ poolId: 1, userId: 1 }, { unique: true });
