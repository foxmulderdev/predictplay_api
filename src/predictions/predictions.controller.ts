import {
  Body,
  Controller,
  Get,
  Param,
  Put,
  Req,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import type { AuthenticatedRequest } from '../auth/guards/auth.guard.js';
import { SavePredictionDto } from './dto/save-prediction.dto.js';
import { PredictionsService } from './predictions.service.js';

@Controller('pools/:poolId')
@UseGuards(AuthGuard)
export class PredictionsController {
  constructor(private readonly predictions: PredictionsService) {}

  @Get('predictions')
  findMine(
    @Req() request: AuthenticatedRequest,
    @Param('poolId') poolId: string,
  ) {
    return this.predictions.findMine(request.user.id, poolId);
  }

  @Put('matches/:matchId/prediction')
  save(
    @Req() request: AuthenticatedRequest,
    @Param('poolId') poolId: string,
    @Param('matchId') matchId: string,
    @Body(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
    dto: SavePredictionDto,
  ) {
    return this.predictions.save(request.user.id, poolId, matchId, dto);
  }
}
