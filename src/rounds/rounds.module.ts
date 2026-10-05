import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { SeasonsModule } from '../seasons/seasons.module';
import { RoundsController } from './rounds.controller';
import { RoundsService } from './rounds.service';
import { Round, RoundSchema } from './schemas/round.schema';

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

