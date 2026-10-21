import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';

@Schema({ _id: false })
export class CustomPushTarget {
  @Prop({ type: Types.ObjectId, required: true }) subscriptionId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true }) userId: Types.ObjectId;
  @Prop({ required: true }) endpointHash: string;
  @Prop({ required: true }) version: string;
}
const TargetSchema = SchemaFactory.createForClass(CustomPushTarget);

@Schema({ timestamps: true })
export class CustomPush {
  @Prop({ type: Types.ObjectId, required: true }) actorId: Types.ObjectId;
  @Prop({ required: true }) senderRole: string;
  @Prop({ required: true }) idempotencyKey: string;
  @Prop({ required: true }) requestHash: string;
  @Prop({ required: true }) scope: string;
  @Prop({ required: true }) scopeId: string;
  @Prop({ required: true }) title: string;
  @Prop({ required: true }) body: string;
  @Prop({ required: true }) destination: string;
  @Prop({ type: [TargetSchema], required: true, select: false }) targets: CustomPushTarget[];
  @Prop({ required: true }) eligibleUsers: number;
  @Prop({ required: true }) devices: number;
  @Prop({ default: 0 }) claimed: number;
  @Prop({ default: 0 }) accepted: number;
  @Prop({ default: 0 }) failed: number;
  @Prop({ default: 0 }) skipped: number;
  @Prop() leaseOwner?: string;
  @Prop() leaseUntil?: Date;
  @Prop({ default: 'pending' }) status: string;
  createdAt: Date;
  updatedAt: Date;
}
export const CustomPushSchema = SchemaFactory.createForClass(CustomPush);
CustomPushSchema.index({ actorId: 1, idempotencyKey: 1 }, { unique: true });

@Schema({ versionKey: false })
export class CustomPushLimit {
  @Prop({ type: String }) _id: string;
  @Prop({ required: true }) nextAt: Date;
  @Prop({ default: 0 }) count: number;
}
export const CustomPushLimitSchema = SchemaFactory.createForClass(CustomPushLimit);
