import { SeasonCalendarService } from './season-calendar.service.js';
import { Round, RoundSchema } from '../rounds/schemas/round.schema.js';
import { SeasonTeam, SeasonTeamSchema } from '../seasons/schemas/season-team.schema.js';
import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module.js';
import { MatchesModule } from '../matches/matches.module.js';
import { Match, MatchSchema } from '../matches/schemas/match.schema.js';
import { RoundsModule } from '../rounds/rounds.module.js';
import { SeasonsModule } from '../seasons/seasons.module.js';
import { PoolsModule } from '../pools/pools.module.js';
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
    forwardRef(() => PoolsModule),
    MongooseModule.forFeature([
      { name: Round.name, schema: RoundSchema },
      { name: SeasonTeam.name, schema: SeasonTeamSchema },
      { name: Match.name, schema: MatchSchema },
      { name: Team.name, schema: TeamSchema },
      { name: Season.name, schema: SeasonSchema },
      { name: FootballSyncState.name, schema: FootballSyncStateSchema },
    ]),
  ],
  controllers: [FootballSyncController],
  providers: [SeasonCalendarService, FootballSyncCronGuard, FootballSyncService, GoalApiService],
  exports: [FootballSyncService, GoalApiService],
})
export class FootballSyncModule {}
