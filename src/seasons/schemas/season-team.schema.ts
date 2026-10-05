import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';

@Schema({ collection: 'seasonTeams' })
export class SeasonTeam {
  @Prop({ type: Types.ObjectId, ref: 'Season', required: true })
  seasonId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Team', required: true })
  teamId: Types.ObjectId;
}

export const SeasonTeamSchema = SchemaFactory.createForClass(SeasonTeam);
SeasonTeamSchema.index({ seasonId: 1, teamId: 1 }, { unique: true });

