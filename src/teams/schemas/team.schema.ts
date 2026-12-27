import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';
import { Types } from 'mongoose';


@Schema({ timestamps: true })
export class Team {
  @Prop({ type: Types.ObjectId, ref: 'League', required: true, index: true })
  leagueId: Types.ObjectId;

  @Prop({ required: true, trim: true, minlength: 1 })
  name: string;

  @Prop({ trim: true })
  shortName?: string;

  @Prop({ trim: true })
  goalApiName?: string;

  @Prop({ trim: true })
  goalApiTeamId?: string;

  @Prop({ required: true, trim: true })
  slug: string;

  @Prop({ trim: true })
  countryCode?: string;

  @Prop({ trim: true })
  logoUrl?: string;

  @Prop({ required: true, default: true })
  active: boolean;

  createdAt: Date;
  updatedAt: Date;
}

export const TeamSchema = SchemaFactory.createForClass(Team);
TeamSchema.index({ leagueId: 1, goalApiTeamId: 1 }, {
  unique: true, partialFilterExpression: { goalApiTeamId: { $type: 'string' } },
});
TeamSchema.index({ leagueId: 1, slug: 1 }, { unique: true });

export function toPublicTeam(item: HydratedDocument<Team>) {
  return {
    id: item._id.toString(),
    leagueId: item.leagueId?.toString() ?? null,
    name: item.name,
    shortName: item.shortName,
    goalApiName: item.goalApiName,
    goalApiTeamId: item.goalApiTeamId,
    slug: item.slug,
    countryCode: item.countryCode,
    logoUrl: item.logoUrl,
    active: item.active,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}
