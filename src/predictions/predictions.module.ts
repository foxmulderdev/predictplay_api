import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module.js';
import { Match, MatchSchema } from '../matches/schemas/match.schema.js';
import { Pool, PoolSchema } from '../pools/schemas/pool.schema.js';
import { PoolMember, PoolMemberSchema } from '../pools/schemas/pool-member.schema.js';
import { PredictionsController } from './predictions.controller.js';
import { PredictionsService } from './predictions.service.js';
import { Prediction, PredictionSchema } from './schemas/prediction.schema.js';
import { PoolRound, PoolRoundSchema } from '../pools/schemas/pool-round.schema.js';

@Module({
  imports: [
    AuthModule,
    MongooseModule.forFeature([
      { name: Prediction.name, schema: PredictionSchema },
      { name: Pool.name, schema: PoolSchema },
      { name: PoolMember.name, schema: PoolMemberSchema },
      { name: Match.name, schema: MatchSchema },
      { name: PoolRound.name, schema: PoolRoundSchema },
    ]),
  ],
  controllers: [PredictionsController],
  providers: [PredictionsService],
  exports: [PredictionsService],
})
export class PredictionsModule {}
