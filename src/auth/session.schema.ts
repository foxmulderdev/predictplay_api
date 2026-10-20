import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';

@Schema({ timestamps: true })
export class AuthSession {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ required: true })
  sessionVersion: number;

  @Prop({ type: String, enum: ['standard', 'persistent'], required: true })
  mode: 'standard' | 'persistent';

  @Prop({ required: true, expires: 0 })
  expiresAt: Date;

  @Prop({ type: Date, default: null })
  revokedAt: Date | null;

  @Prop({ default: 0 })
  rotation: number;
}

export const AuthSessionSchema = SchemaFactory.createForClass(AuthSession);

@Schema({ versionKey: false })
export class RefreshToken {
  @Prop({ type: Types.ObjectId, ref: 'AuthSession', required: true, index: true })
  sessionId: Types.ObjectId;

  @Prop({ required: true, unique: true, select: false })
  tokenHash: string;

  @Prop({ required: true, expires: 0 })
  expiresAt: Date;

  @Prop({ type: Date, default: null })
  usedAt: Date | null;
}

export const RefreshTokenSchema = SchemaFactory.createForClass(RefreshToken);
