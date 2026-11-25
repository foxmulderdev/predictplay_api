import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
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
}
