import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { User } from '../../users/schemas/user.schema.js';
import { Group } from './group.schema.js';

export enum GroupRole {
  Owner = 'owner',
  Member = 'member',
}

@Schema({ collection: 'groupMembers' })
export class GroupMember {
  @Prop({ type: Types.ObjectId, ref: Group.name, required: true })
  groupId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: User.name, required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ type: String, enum: GroupRole, required: true })
  role: GroupRole;

  @Prop({ required: true, default: Date.now })
  joinedAt: Date;
}

export const GroupMemberSchema = SchemaFactory.createForClass(GroupMember);
GroupMemberSchema.index({ groupId: 1, userId: 1 }, { unique: true });
