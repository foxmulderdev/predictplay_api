import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module.js';
import { Group, GroupSchema } from '../groups/schemas/group.schema.js';
import { Pool, PoolSchema } from '../pools/schemas/pool.schema.js';
import { PoolMember, PoolMemberSchema } from '../pools/schemas/pool-member.schema.js';
import { PoolRound, PoolRoundSchema } from '../pools/schemas/pool-round.schema.js';
import { Round, RoundSchema } from '../rounds/schemas/round.schema.js';
import { Match, MatchSchema } from '../matches/schemas/match.schema.js';
import { Prediction, PredictionSchema } from '../predictions/schemas/prediction.schema.js';
import { HomeController } from './home.controller.js';
import { HomeService } from './home.service.js';
import { PoolsModule } from '../pools/pools.module.js';
import { PoolPlayoff, PoolPlayoffSchema } from '../pools/schemas/pool-playoff.schema.js';
import { PoolPlayoffSlot, PoolPlayoffSlotSchema } from '../pools/schemas/pool-playoff-slot.schema.js';
@Module({ imports:[AuthModule,PoolsModule,MongooseModule.forFeature([{name:Group.name,schema:GroupSchema},{name:Pool.name,schema:PoolSchema},{name:PoolMember.name,schema:PoolMemberSchema},{name:PoolRound.name,schema:PoolRoundSchema},{name:Round.name,schema:RoundSchema},{name:Match.name,schema:MatchSchema},{name:Prediction.name,schema:PredictionSchema},{name:PoolPlayoff.name,schema:PoolPlayoffSchema},{name:PoolPlayoffSlot.name,schema:PoolPlayoffSlotSchema}])],controllers:[HomeController],providers:[HomeService] })
export class HomeModule {}
