import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import type { HydratedDocument } from 'mongoose';


@Schema({ timestamps: true })
export class League {
  @Prop({ type: Types.ObjectId, ref: 'Sport', required: true })
  sportId: Types.ObjectId;

  @Prop({ required: true, trim: true, minlength: 1 })
  name: string;

  @Prop({ required: true, trim: true })
  slug: string;

  @Prop({ trim: true })
  countryCode?: string;

  @Prop({ required: true, default: true })
  active: boolean;

  createdAt: Date;
  updatedAt: Date;
}

export const LeagueSchema = SchemaFactory.createForClass(League);
LeagueSchema.index({ sportId: 1, slug: 1 }, { unique: true });

export function toPublicLeague(item: HydratedDocument<League>) {
  return {
    id: item._id.toString(),
    sportId: item.sportId.toString(),
    name: item.name,
    slug: item.slug,
    countryCode: item.countryCode,
    active: item.active,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

