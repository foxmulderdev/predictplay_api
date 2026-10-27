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
import { PoolTreasuryService } from './pool-treasury.service.js';
import { UpdatePoolTreasuryDto } from './dto/update-pool-treasury.dto.js';
import { UpdatePlayerTreasuryDto } from './dto/update-player-treasury.dto.js';

@Controller()
@UseGuards(AuthGuard)
export class PoolTreasuryController {
  constructor(private readonly treasuryService: PoolTreasuryService) {}

  @Get('treasury/pools')
  getTreasuryPools(@Req() req: AuthenticatedRequest) {
    return this.treasuryService.getManageablePools(req.user);
  }

  @Get('pools/manageable')
  getManageablePools(@Req() req: AuthenticatedRequest) {
    return this.treasuryService.getManageablePools(req.user);
  }

  @Get('pools/:poolId/treasury')
  getPoolTreasury(
    @Req() req: AuthenticatedRequest,
    @Param('poolId') poolId: string,
  ) {
    return this.treasuryService.getPoolTreasury(req.user, poolId);
  }

  @Get('pools/:poolId/treasury/players')
  getPoolPlayersTreasury(
    @Req() req: AuthenticatedRequest,
    @Param('poolId') poolId: string,
  ) {
    return this.treasuryService.getPoolPlayersTreasury(req.user, poolId);
  }

  @Put('pools/:poolId/treasury/players/:userId')
  updatePlayerTreasury(
    @Req() req: AuthenticatedRequest,
    @Param('poolId') poolId: string,
    @Param('userId') userId: string,
    @Body(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
    dto: UpdatePlayerTreasuryDto,
  ) {
    return this.treasuryService.updatePlayerTreasury(req.user, poolId, userId, dto);
  }

  @Get('pools/:poolId/treasury/rounds/:roundId')
  getRoundTreasury(
    @Req() req: AuthenticatedRequest,
    @Param('poolId') poolId: string,
    @Param('roundId') roundId: string,
  ) {
    return this.treasuryService.getRoundTreasury(req.user, poolId, roundId);
  }

  @Put('pools/:poolId/treasury/rounds/:roundId')
  updateRoundTreasury(
    @Req() req: AuthenticatedRequest,
    @Param('poolId') poolId: string,
    @Param('roundId') roundId: string,
    @Body(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
    dto: UpdatePoolTreasuryDto,
  ) {
    return this.treasuryService.updateRoundTreasury(req.user, poolId, roundId, dto);
  }
}
