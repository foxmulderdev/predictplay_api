import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import type { HydratedDocument } from 'mongoose';


@Schema({ timestamps: true })
export class Season {
  @Prop({ type: Types.ObjectId, ref: 'League', required: true })
  leagueId: Types.ObjectId;

  @Prop({ required: true, trim: true, minlength: 1 })
  name: string;

  @Prop({ required: true, trim: true })
  slug: string;

  @Prop({  })
  startDate?: Date;

  @Prop({  })
  endDate?: Date;

  @Prop({ required: true, default: true })
  active: boolean;

  createdAt: Date;
  updatedAt: Date;
}

export const SeasonSchema = SchemaFactory.createForClass(Season);
SeasonSchema.index({ leagueId: 1, slug: 1 }, { unique: true });

export function toPublicSeason(item: HydratedDocument<Season>) {
  return {
    id: item._id.toString(),
    leagueId: item.leagueId.toString(),
    name: item.name,
    slug: item.slug,
    startDate: item.startDate,
    endDate: item.endDate,
    active: item.active,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

