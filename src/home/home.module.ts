import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { Group, GroupSchema } from '../groups/schemas/group.schema';
import { Pool, PoolSchema } from '../pools/schemas/pool.schema';
import { PoolMember, PoolMemberSchema } from '../pools/schemas/pool-member.schema';
import { PoolRound, PoolRoundSchema } from '../pools/schemas/pool-round.schema';
import { Round, RoundSchema } from '../rounds/schemas/round.schema';
import { Match, MatchSchema } from '../matches/schemas/match.schema';
import { Prediction, PredictionSchema } from '../predictions/schemas/prediction.schema';
import { HomeController } from './home.controller';
import { HomeService } from './home.service';
@Module({ imports:[AuthModule,MongooseModule.forFeature([{name:Group.name,schema:GroupSchema},{name:Pool.name,schema:PoolSchema},{name:PoolMember.name,schema:PoolMemberSchema},{name:PoolRound.name,schema:PoolRoundSchema},{name:Round.name,schema:RoundSchema},{name:Match.name,schema:MatchSchema},{name:Prediction.name,schema:PredictionSchema}])],controllers:[HomeController],providers:[HomeService] })
export class HomeModule {}
