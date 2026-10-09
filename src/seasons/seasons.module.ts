import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module.js';
import { LeaguesModule } from '../leagues/leagues.module.js';
import { TeamsModule } from '../teams/teams.module.js';
import { SeasonsController } from './seasons.controller.js';
import { SeasonsService } from './seasons.service.js';
import { Season, SeasonSchema } from './schemas/season.schema.js';
import { SeasonTeam, SeasonTeamSchema } from './schemas/season-team.schema.js';
import { Match, MatchSchema } from '../matches/schemas/match.schema.js';

@Module({
  imports: [
    AuthModule,
    LeaguesModule,
    TeamsModule,
    MongooseModule.forFeature([
      { name: Season.name, schema: SeasonSchema },
      { name: SeasonTeam.name, schema: SeasonTeamSchema },
      { name: Match.name, schema: MatchSchema },
    ]),
  ],
  controllers: [SeasonsController],
  providers: [SeasonsService],
  exports: [SeasonsService],
})
export class SeasonsModule {}

