import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module.js';
import { GroupsModule } from '../groups/groups.module.js';
import { SeasonsModule } from '../seasons/seasons.module.js';
import { PoolsController } from './pools.controller.js';
import { PoolsService } from './pools.service.js';
import { Pool, PoolSchema } from './schemas/pool.schema.js';
import { PoolMember, PoolMemberSchema } from './schemas/pool-member.schema.js';
import { Prediction, PredictionSchema } from '../predictions/schemas/prediction.schema.js';
import { Round, RoundSchema } from '../rounds/schemas/round.schema.js';
import { Match, MatchSchema } from '../matches/schemas/match.schema.js';
import { PoolRound, PoolRoundSchema } from './schemas/pool-round.schema.js';
import { Group, GroupSchema } from '../groups/schemas/group.schema.js';
import { GroupMember, GroupMemberSchema } from '../groups/schemas/group-member.schema.js';
import { PoolInvite, PoolInviteSchema } from './schemas/pool-invite.schema.js';
import { PoolInvitesController } from './pool-invites.controller.js';
import { PoolInvitesService } from './pool-invites.service.js';

@Module({
  imports: [
    AuthModule,
    GroupsModule,
    SeasonsModule,
    MongooseModule.forFeature([
      { name: Pool.name, schema: PoolSchema },
      { name: PoolMember.name, schema: PoolMemberSchema },
      { name: Prediction.name, schema: PredictionSchema },
      { name: Round.name, schema: RoundSchema },
      { name: Match.name, schema: MatchSchema },
      { name: PoolRound.name, schema: PoolRoundSchema },
      { name: Group.name, schema: GroupSchema },
      { name: GroupMember.name, schema: GroupMemberSchema },
      { name: PoolInvite.name, schema: PoolInviteSchema },
    ]),
  ],
  controllers: [PoolsController, PoolInvitesController],
  providers: [PoolsService, PoolInvitesService],
  exports: [PoolsService],
})
export class PoolsModule {}
