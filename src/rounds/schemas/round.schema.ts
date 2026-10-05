import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import type { HydratedDocument } from 'mongoose';

export enum RoundStatus {
  Scheduled = 'scheduled',
  Active = 'active',
  Finished = 'finished',
}

@Schema({  })
export class Round {
  @Prop({ type: Types.ObjectId, ref: 'Season', required: true })
  seasonId: Types.ObjectId;

  @Prop({ required: true, min: 1, validate: Number.isInteger })
  number: number;

  @Prop({ required: true, trim: true, minlength: 1 })
  name: string;

  @Prop({  })
  startDate?: Date;

  @Prop({  })
  endDate?: Date;

  @Prop({ type: String, enum: RoundStatus, required: true, default: RoundStatus.Scheduled })
  status: RoundStatus;
}

export const RoundSchema = SchemaFactory.createForClass(Round);
RoundSchema.index({ seasonId: 1, number: 1 }, { unique: true });

export function toPublicRound(item: HydratedDocument<Round>) {
  return {
    id: item._id.toString(),
    seasonId: item.seasonId.toString(),
    number: item.number,
    name: item.name,
    startDate: item.startDate,
    endDate: item.endDate,
    status: item.status,
  };
}

