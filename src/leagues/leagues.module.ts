import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { SportsModule } from '../sports/sports.module';
import { LeaguesController } from './leagues.controller';
import { LeaguesService } from './leagues.service';
import { League, LeagueSchema } from './schemas/league.schema';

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

