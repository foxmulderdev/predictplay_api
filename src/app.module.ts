import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AuthModule } from './auth/auth.module.js';
import { GroupsModule } from './groups/groups.module.js';
import { PoolsModule } from './pools/pools.module.js';
import { SportsModule } from './sports/sports.module.js';
import { LeaguesModule } from './leagues/leagues.module.js';
import { SeasonsModule } from './seasons/seasons.module.js';
import { TeamsModule } from './teams/teams.module.js';
import { RoundsModule } from './rounds/rounds.module.js';
import { MatchesModule } from './matches/matches.module.js';
import { PredictionsModule } from './predictions/predictions.module.js';
import { HomeModule } from './home/home.module.js';
import { PushModule } from './push/push.module.js';
import { PaymentAccountsModule } from './payment-accounts/payment-accounts.module.js';
import { FootballSyncModule } from './football-sync/football-sync.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        uri: config.getOrThrow<string>('MONGODB_URI'),
      }),
    }),
    AuthModule,
    GroupsModule,
    PoolsModule,
    SportsModule,
    LeaguesModule,
    SeasonsModule,
    TeamsModule,
    RoundsModule,
    MatchesModule,
    PredictionsModule,
    HomeModule,
    PushModule,
    PaymentAccountsModule,
    FootballSyncModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}

