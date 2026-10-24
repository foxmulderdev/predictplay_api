import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

@Schema({ collection: 'footballSyncStates', versionKey: false })
export class FootballSyncState {
  @Prop({ type: String }) _id: string;
  @Prop() leaseOwner?: string;
  @Prop() leaseUntil?: Date;
  @Prop() lastStartedAt?: Date;
  @Prop() lastCompletedAt?: Date;
  @Prop() lastResult?: string;
}

export const FootballSyncStateSchema = SchemaFactory.createForClass(FootballSyncState);
