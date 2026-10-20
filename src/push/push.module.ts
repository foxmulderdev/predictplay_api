import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module.js';
import { Pool, PoolSchema } from '../pools/schemas/pool.schema.js';
import { PoolMember, PoolMemberSchema } from '../pools/schemas/pool-member.schema.js';
import { PoolRound, PoolRoundSchema } from '../pools/schemas/pool-round.schema.js';
import { Match, MatchSchema } from '../matches/schemas/match.schema.js';
import { Prediction, PredictionSchema } from '../predictions/schemas/prediction.schema.js';
import { Round, RoundSchema } from '../rounds/schemas/round.schema.js';
import { GroupMember, GroupMemberSchema } from '../groups/schemas/group-member.schema.js';
import { PushSubscription, PushSubscriptionSchema } from './schemas/push-subscription.schema.js';
import { PushDelivery, PushDeliverySchema } from './schemas/push-delivery.schema.js';
import { PushController } from './push.controller.js';
import { PushCronGuard } from './push-cron.guard.js';
import { PushService } from './push.service.js';
import { User, UserSchema } from '../users/schemas/user.schema.js';

@Module({
  imports: [
    AuthModule,
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: PushSubscription.name, schema: PushSubscriptionSchema },
      { name: PushDelivery.name, schema: PushDeliverySchema },
      { name: Pool.name, schema: PoolSchema },
      { name: PoolMember.name, schema: PoolMemberSchema },
      { name: PoolRound.name, schema: PoolRoundSchema },
      { name: Match.name, schema: MatchSchema },
      { name: Prediction.name, schema: PredictionSchema },
      { name: Round.name, schema: RoundSchema },
      { name: GroupMember.name, schema: GroupMemberSchema },
    ]),
  ],
  controllers: [PushController],
  providers: [PushService, PushCronGuard],
  exports: [PushService],
})
export class PushModule {}
