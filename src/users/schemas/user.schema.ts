import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';
import { UserRole } from '../user-role.enum.js';

export type UserDocument = HydratedDocument<User>;

@Schema({ timestamps: true })
export class User {
  @Prop({ type: Number, default: 0 })
  sessionVersion: number;

  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ required: true, lowercase: true, trim: true, unique: true })
  email: string;

  @Prop({ type: String, enum: UserRole, required: true, default: UserRole.User })
  role: UserRole;

  @Prop({ type: Boolean, default: false })
  pushNotificationsEnabled: boolean;

  @Prop({
    type: String,
    required: function (this: User) { return !this.googleId; },
    select: false,
  })
  passwordHash?: string;

  @Prop({ type: String, unique: true, sparse: true })
  googleId?: string;

  @Prop({ select: false, index: true, sparse: true })
  passwordResetTokenHash?: string;

  @Prop({ type: Date, select: false })
  passwordResetExpiresAt?: Date;

  createdAt: Date;
  updatedAt: Date;
}

export const UserSchema = SchemaFactory.createForClass(User);

export function toPublicUser(user: UserDocument) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role ?? UserRole.User,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}
