import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module.js';
import { LeaguesModule } from '../leagues/leagues.module.js';

import { TeamsController } from './teams.controller.js';
import { TeamsService } from './teams.service.js';
import { Team, TeamSchema } from './schemas/team.schema.js';

@Module({
  imports: [
    AuthModule,
    LeaguesModule,

    MongooseModule.forFeature([
      { name: Team.name, schema: TeamSchema },
    ]),
  ],
  controllers: [TeamsController],
  providers: [TeamsService],
  exports: [TeamsService],
})
export class TeamsModule {}

