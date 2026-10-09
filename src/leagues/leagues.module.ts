import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module.js';
import { SportsModule } from '../sports/sports.module.js';
import { LeaguesController } from './leagues.controller.js';
import { LeaguesService } from './leagues.service.js';
import { League, LeagueSchema } from './schemas/league.schema.js';

@Module({
  imports: [
    AuthModule,
    SportsModule,
    MongooseModule.forFeature([
      { name: League.name, schema: LeagueSchema },
    ]),
  ],
  controllers: [LeaguesController],
  providers: [LeaguesService],
  exports: [LeaguesService],
})
export class LeaguesModule {}

