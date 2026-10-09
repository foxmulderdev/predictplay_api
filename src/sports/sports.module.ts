import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module.js';

import { SportsController } from './sports.controller.js';
import { SportsService } from './sports.service.js';
import { Sport, SportSchema } from './schemas/sport.schema.js';

@Module({
  imports: [
    AuthModule,

    MongooseModule.forFeature([
      { name: Sport.name, schema: SportSchema },
    ]),
  ],
  controllers: [SportsController],
  providers: [SportsService],
  exports: [SportsService],
})
export class SportsModule {}

