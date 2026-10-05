import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';


@Schema({ timestamps: true })
export class Sport {
  @Prop({ required: true, trim: true, minlength: 1 })
  name: string;

  @Prop({ required: true, trim: true, unique: true })
  slug: string;

  @Prop({ required: true, default: true })
  active: boolean;

  createdAt: Date;
  updatedAt: Date;
}

export const SportSchema = SchemaFactory.createForClass(Sport);

export function toPublicSport(item: HydratedDocument<Sport>) {
  return {
    id: item._id.toString(),
    name: item.name,
    slug: item.slug,
    active: item.active,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

