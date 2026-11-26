import { forwardRef, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module.js';
import { GroupsModule } from '../groups/groups.module.js';
import { SeasonsModule } from '../seasons/seasons.module.js';
import { FootballSyncModule } from '../football-sync/football-sync.module.js';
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
import { PoolRoundTreasury, PoolRoundTreasurySchema } from './schemas/pool-round-treasury.schema.js';
import { PoolPlayerTreasury, PoolPlayerTreasurySchema } from './schemas/pool-player-treasury.schema.js';
import { PoolTreasuryController } from './pool-treasury.controller.js';
import { PoolTreasuryService } from './pool-treasury.service.js';
import { User, UserSchema } from '../users/schemas/user.schema.js';
import { Team, TeamSchema } from '../teams/schemas/team.schema.js';
import { PoolPlayoff, PoolPlayoffSchema } from './schemas/pool-playoff.schema.js';
import { PoolPlayoffSlot, PoolPlayoffSlotSchema } from './schemas/pool-playoff-slot.schema.js';
import { PoolPlayoffMatch, PoolPlayoffMatchSchema } from './schemas/pool-playoff-match.schema.js';
import { PoolPlayoffController } from './pool-playoff.controller.js';
import { PoolPlayoffService } from './pool-playoff.service.js';

@Module({
  imports: [
    AuthModule,
    GroupsModule,
    SeasonsModule,
    forwardRef(() => FootballSyncModule),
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
      { name: PoolRoundTreasury.name, schema: PoolRoundTreasurySchema },
      { name: PoolPlayerTreasury.name, schema: PoolPlayerTreasurySchema },
      { name: User.name, schema: UserSchema },
      { name: Team.name, schema: TeamSchema },
      { name: PoolPlayoff.name, schema: PoolPlayoffSchema },
      { name: PoolPlayoffSlot.name, schema: PoolPlayoffSlotSchema },
      { name: PoolPlayoffMatch.name, schema: PoolPlayoffMatchSchema },
    ]),
  ],
  controllers: [PoolsController, PoolInvitesController, PoolTreasuryController, PoolPlayoffController],
  providers: [PoolsService, PoolInvitesService, PoolTreasuryService, PoolPlayoffService],
  exports: [PoolsService, PoolTreasuryService, PoolPlayoffService],
})
export class PoolsModule {}
