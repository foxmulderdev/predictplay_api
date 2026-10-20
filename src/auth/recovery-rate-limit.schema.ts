import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

@Schema({ versionKey: false })
export class RecoveryRateLimit {
  @Prop({ type: String })
  _id: string;

  @Prop({ required: true })
  count: number;

  @Prop({ required: true, expires: 0 })
  expiresAt: Date;
}

export const RecoveryRateLimitSchema = SchemaFactory.createForClass(RecoveryRateLimit);
