import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Req,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import type { AuthenticatedRequest } from '../auth/guards/auth.guard.js';
import { PoolPlayoffService } from './pool-playoff.service.js';
import { CreatePoolPlayoffDto } from './dto/create-pool-playoff.dto.js';
import { UpdatePlayoffSlotPaymentDto } from './dto/update-playoff-slot-payment.dto.js';
import { UpdatePoolPlayoffFeeDto } from './dto/update-pool-playoff-fee.dto.js';
import { UpdatePoolPlayoffRoundsDto } from './dto/update-pool-playoff-rounds.dto.js';
import { ResolvePlayoffFinalDto } from './dto/resolve-playoff-final.dto.js';
import { UpsertPlayoffLegDto } from './dto/upsert-playoff-leg.dto.js';

@Controller('pools/:poolId/playoff')
@UseGuards(AuthGuard)
export class PoolPlayoffController {
  constructor(private readonly playoffService: PoolPlayoffService) {}

  @Get()
  getPlayoff(
    @Req() req: AuthenticatedRequest,
    @Param('poolId') poolId: string,
  ) {
    return this.playoffService.getPlayoff(req.user, poolId);
  }

  @Post('sync')
  syncPlayoff(
    @Req() req: AuthenticatedRequest,
    @Param('poolId') poolId: string,
  ) {
    return this.playoffService.syncAndGetPlayoff(req.user, poolId);
  }

  @Post()
  createPlayoff(
    @Req() req: AuthenticatedRequest,
    @Param('poolId') poolId: string,
    @Body(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }))
    dto: CreatePoolPlayoffDto,
  ) {
    return this.playoffService.createPlayoff(req.user, poolId, dto);
  }

  @Post('draw')
  drawTeam(
    @Req() req: AuthenticatedRequest,
    @Param('poolId') poolId: string,
  ) {
    return this.playoffService.drawTeam(req.user, poolId);
  }

  @Patch('slots/:slotId/payment')
  updateSlotPayment(
    @Req() req: AuthenticatedRequest,
    @Param('poolId') poolId: string,
    @Param('slotId') slotId: string,
    @Body(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
    dto: UpdatePlayoffSlotPaymentDto,
  ) {
    return this.playoffService.updateSlotPayment(req.user, poolId, slotId, dto);
  }

  @Patch('fee')
  updateEntryFee(
    @Req() req: AuthenticatedRequest,
    @Param('poolId') poolId: string,
    @Body(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
    dto: UpdatePoolPlayoffFeeDto,
  ) {
    return this.playoffService.updateEntryFee(req.user, poolId, dto);
  }

  @Patch('rounds')
  updateRounds(
    @Req() req: AuthenticatedRequest,
    @Param('poolId') poolId: string,
    @Body(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
    dto: UpdatePoolPlayoffRoundsDto,
  ) {
    return this.playoffService.updateRounds(req.user, poolId, dto);
  }

  @Patch('final/winner')
  resolveFinalWinner(
    @Req() req: AuthenticatedRequest,
    @Param('poolId') poolId: string,
    @Body(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
    dto: ResolvePlayoffFinalDto,
  ) {
    return this.playoffService.resolveFinalWinner(req.user, poolId, dto);
  }

  @Put('matches')
  upsertMatchLeg(
    @Req() req: AuthenticatedRequest,
    @Param('poolId') poolId: string,
    @Body(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
    dto: UpsertPlayoffLegDto,
  ) {
    return this.playoffService.upsertMatchLeg(req.user, poolId, dto);
  }
}
