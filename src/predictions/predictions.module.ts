import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { Match, MatchSchema } from '../matches/schemas/match.schema';
import { Pool, PoolSchema } from '../pools/schemas/pool.schema';
import { PoolMember, PoolMemberSchema } from '../pools/schemas/pool-member.schema';
import { PredictionsController } from './predictions.controller';
import { PredictionsService } from './predictions.service';
import { Prediction, PredictionSchema } from './schemas/prediction.schema';
import { PoolRound, PoolRoundSchema } from '../pools/schemas/pool-round.schema';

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
