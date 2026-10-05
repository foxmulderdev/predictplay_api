import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { LeaguesModule } from '../leagues/leagues.module';
import { TeamsModule } from '../teams/teams.module';
import { SeasonsController } from './seasons.controller';
import { SeasonsService } from './seasons.service';
import { Season, SeasonSchema } from './schemas/season.schema';
import { SeasonTeam, SeasonTeamSchema } from './schemas/season-team.schema';
import { Match, MatchSchema } from '../matches/schemas/match.schema';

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

