import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';

import { SportsController } from './sports.controller';
import { SportsService } from './sports.service';
import { Sport, SportSchema } from './schemas/sport.schema';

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

