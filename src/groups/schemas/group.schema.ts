import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import type { HydratedDocument } from 'mongoose';
import { User } from '../../users/schemas/user.schema.js';

export type GroupDocument = HydratedDocument<Group>;

@Schema({ timestamps: true })
export class Group {
  @Prop({ required: true, trim: true, minlength: 1, maxlength: 100 })
  name: string;

  @Prop({ trim: true, maxlength: 500 })
  description?: string;

  @Prop({ type: Types.ObjectId, ref: User.name, required: true })
  ownerId: Types.ObjectId;

  @Prop({ required: true, unique: true })
  inviteCode: string;

  createdAt: Date;
  updatedAt: Date;
}

export const GroupSchema = SchemaFactory.createForClass(Group);

export function toPublicGroup(group: GroupDocument) {
  return {
    id: group._id.toString(),
    name: group.name,
    description: group.description,
    ownerId: group.ownerId.toString(),
    inviteCode: group.inviteCode,
    createdAt: group.createdAt,
    updatedAt: group.updatedAt,
  };
}
