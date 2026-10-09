import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';

@Schema({ timestamps: true })
export class PushSubscription {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ required: true, unique: true })
  endpointHash: string;

  // AES-256-GCM envelope containing endpoint, p256dh and auth; never returned by the API.
  @Prop({ required: true, select: false })
  encryptedSubscription: string;

  @Prop({ type: String, enum: ['android', 'desktop', 'ios', 'unknown'], default: 'unknown' })
  platform: string;

  @Prop()
  lastTestAt?: Date;

  createdAt: Date;
  updatedAt: Date;
}

export const PushSubscriptionSchema = SchemaFactory.createForClass(PushSubscription);
