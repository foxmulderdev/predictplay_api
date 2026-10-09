import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import type { HydratedDocument } from 'mongoose';
import { Group } from '../../groups/schemas/group.schema.js';
import { Season } from '../../seasons/schemas/season.schema.js';
import { User } from '../../users/schemas/user.schema.js';

export type PoolDocument = HydratedDocument<Pool>;

export enum PoolStatus {
  Active = 'active',
  Finished = 'finished',
}

@Schema({ timestamps: true })
export class Pool {
  @Prop({ required: true, trim: true, minlength: 1, maxlength: 100 })
  name: string;

  @Prop({ trim: true, maxlength: 500 })
  description?: string;

  @Prop({ type: Types.ObjectId, ref: Group.name, required: true, index: true })
  groupId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: Season.name, required: true, index: true })
  seasonId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: User.name, required: true })
  createdBy: Types.ObjectId;

  @Prop({ type: String, enum: PoolStatus, default: PoolStatus.Active, required: true })
  status: PoolStatus;

  createdAt: Date;
  updatedAt: Date;
}

export const PoolSchema = SchemaFactory.createForClass(Pool);

export function toPublicPool(pool: PoolDocument) {
  return {
    id: pool._id.toString(),
    name: pool.name,
    description: pool.description,
    groupId: pool.groupId.toString(),
    seasonId: pool.seasonId?.toString() ?? null,
    status: pool.status,
    createdBy: pool.createdBy.toString(),
    createdAt: pool.createdAt,
    updatedAt: pool.updatedAt,
  };
}
