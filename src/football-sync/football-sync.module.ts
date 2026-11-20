import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module.js';
import { MatchesModule } from '../matches/matches.module.js';
import { Match, MatchSchema } from '../matches/schemas/match.schema.js';
import { RoundsModule } from '../rounds/rounds.module.js';
import { SeasonsModule } from '../seasons/seasons.module.js';
import { Team, TeamSchema } from '../teams/schemas/team.schema.js';
import { Season, SeasonSchema } from '../seasons/schemas/season.schema.js';
import { FootballSyncController } from './football-sync.controller.js';
import { FootballSyncCronGuard } from './football-sync-cron.guard.js';
import { FootballSyncService } from './football-sync.service.js';
import { GoalApiService } from './goal-api.service.js';
import { FootballSyncState, FootballSyncStateSchema } from './schemas/football-sync-state.schema.js';

@Module({
  imports: [
    AuthModule,
    MatchesModule,
    RoundsModule,
    SeasonsModule,
    MongooseModule.forFeature([
      { name: Match.name, schema: MatchSchema },
      { name: Team.name, schema: TeamSchema },
      { name: Season.name, schema: SeasonSchema },
      { name: FootballSyncState.name, schema: FootballSyncStateSchema },
    ]),
  ],
  controllers: [FootballSyncController],
  providers: [FootballSyncCronGuard, FootballSyncService, GoalApiService],
  exports: [FootballSyncService],
})
export class FootballSyncModule {}
