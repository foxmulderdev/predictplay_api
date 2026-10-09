import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';

@Schema({ timestamps: true })
export class PushDelivery {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Pool', required: true })
  poolId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Round', required: true })
  roundId: Types.ObjectId;

  @Prop({ required: true })
  windowStart: Date;

  // Reserve before contacting the provider: ambiguous network failures are not retried.
  @Prop({ type: [String], default: [], select: false })
  attemptedEndpoints: string[];

  @Prop({ default: 0 })
  accepted: number;

  @Prop({ default: 0 })
  failed: number;

  @Prop({ default: 0 })
  skipped: number;

  createdAt: Date;
  updatedAt: Date;
}

export const PushDeliverySchema = SchemaFactory.createForClass(PushDelivery);
PushDeliverySchema.index({ userId: 1, poolId: 1, roundId: 1, windowStart: 1 }, { unique: true });
