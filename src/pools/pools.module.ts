import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { GroupsModule } from '../groups/groups.module';
import { SeasonsModule } from '../seasons/seasons.module';
import { PoolsController } from './pools.controller';
import { PoolsService } from './pools.service';
import { Pool, PoolSchema } from './schemas/pool.schema';
import { PoolMember, PoolMemberSchema } from './schemas/pool-member.schema';
import { Prediction, PredictionSchema } from '../predictions/schemas/prediction.schema';
import { Round, RoundSchema } from '../rounds/schemas/round.schema';
import { Match, MatchSchema } from '../matches/schemas/match.schema';
import { PoolRound, PoolRoundSchema } from './schemas/pool-round.schema';
import { Group, GroupSchema } from '../groups/schemas/group.schema';
import { GroupMember, GroupMemberSchema } from '../groups/schemas/group-member.schema';
import { PoolInvite, PoolInviteSchema } from './schemas/pool-invite.schema';
import { PoolInvitesController } from './pool-invites.controller';
import { PoolInvitesService } from './pool-invites.service';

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
})
export class PoolsModule {}
