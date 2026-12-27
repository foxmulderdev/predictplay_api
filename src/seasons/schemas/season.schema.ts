import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import type { HydratedDocument } from 'mongoose';


@Schema({ _id: false })
export class GoalSeason {
  @Prop({ required: true }) leagueId: string;
  @Prop({ required: true }) leagueYear: string;
  @Prop({ required: true }) stageKey: string;
  @Prop({ required: true }) stageName: string;
}

@Schema({ timestamps: true })
export class Season {
  @Prop({ type: SchemaFactory.createForClass(GoalSeason) })
  goalApi?: GoalSeason;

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

SeasonSchema.index(
  { leagueId: 1, 'goalApi.leagueId': 1, 'goalApi.leagueYear': 1, 'goalApi.stageKey': 1 },
  { unique: true, partialFilterExpression: { 'goalApi.stageKey': { $exists: true } } },
);

export function toPublicSeason(item: HydratedDocument<Season>) {
  return {
    id: item._id.toString(),
    leagueId: item.leagueId.toString(),
    name: item.name,
    slug: item.slug,
    goalApi: item.goalApi,
    startDate: item.startDate,
    endDate: item.endDate,
    active: item.active,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

