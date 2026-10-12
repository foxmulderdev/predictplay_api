import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module.js';
import { PredictionsModule } from '../predictions/predictions.module.js';
import { RoundsModule } from '../rounds/rounds.module.js';
import { SeasonsModule } from '../seasons/seasons.module.js';
import { TeamsModule } from '../teams/teams.module.js';
import { MatchesController } from './matches.controller.js';
import { MatchesService } from './matches.service.js';
import { MatchesSyncController } from './matches-sync.controller.js';
import { PushCronGuard } from '../push/push-cron.guard.js';
import { Match, MatchSchema } from './schemas/match.schema.js';

@Module({
  imports: [
    AuthModule,
    PredictionsModule,
    RoundsModule,
    SeasonsModule,
    TeamsModule,
    MongooseModule.forFeature([
      { name: Match.name, schema: MatchSchema },
    ]),
  ],
  controllers: [MatchesController, MatchesSyncController],
  providers: [MatchesService, PushCronGuard],
  exports: [MatchesService],
})
export class MatchesModule {}

