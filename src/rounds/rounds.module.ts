import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module.js';
import { SeasonsModule } from '../seasons/seasons.module.js';
import { RoundsController } from './rounds.controller.js';
import { RoundsService } from './rounds.service.js';
import { Round, RoundSchema } from './schemas/round.schema.js';

@Module({
  imports: [
    AuthModule,
    SeasonsModule,
    MongooseModule.forFeature([
      { name: Round.name, schema: RoundSchema },
    ]),
  ],
  controllers: [RoundsController],
  providers: [RoundsService],
  exports: [RoundsService],
})
export class RoundsModule {}

