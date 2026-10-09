import {
  Body,
  Controller,
  Delete,
  Get,
  Patch,
  Param,
  Post,
  Req,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import type { AuthenticatedRequest } from '../auth/guards/auth.guard.js';
import { CreatePoolDto } from './dto/create-pool.dto.js';
import { UpdatePoolStatusDto } from './dto/update-pool-status.dto.js';
import { PoolsService } from './pools.service.js';

@Controller()
@UseGuards(AuthGuard)
export class PoolsController {
  constructor(private readonly pools: PoolsService) {}

  @Post('groups/:groupId/pools')
  create(
    @Req() request: AuthenticatedRequest,
    @Param('groupId') groupId: string,
    @Body() dto: CreatePoolDto,
  ) {
    return this.pools.create(request.user.id, groupId, dto);
  }

  @Get('groups/:groupId/pools')
  findByGroup(
    @Req() request: AuthenticatedRequest,
    @Param('groupId') groupId: string,
  ) {
    return this.pools.findByGroup(request.user.id, groupId);
  }

  @Get('pools/:id')
  findOne(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.pools.findOne(request.user.id, id);
  }

  @Patch('pools/:poolId/status')
  updateStatus(
    @Req() request: AuthenticatedRequest,
    @Param('poolId') poolId: string,
    @Body(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true })) dto: UpdatePoolStatusDto,
  ) {
    return this.pools.updateStatus(request.user.id, poolId, dto.status);
  }

  @Post('pools/:id/join')
  join(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.pools.join(request.user.id, id);
  }

  @Get('pools/:id/members')
  findMembers(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.pools.findMembers(request.user.id, id);
  }

  @Get('pools/:poolId/standings')
  standings(@Req() request: AuthenticatedRequest, @Param('poolId') poolId: string) {
    return this.pools.standings(request.user.id, poolId);
  }

  @Get('pools/:poolId/rounds')
  findRounds(@Req() request: AuthenticatedRequest, @Param('poolId') poolId: string) {
    return this.pools.findRounds(request.user.id, poolId);
  }

  @Post('pools/:poolId/rounds/:roundId')
  enableRound(@Req() request: AuthenticatedRequest, @Param('poolId') poolId: string, @Param('roundId') roundId: string) {
    return this.pools.enableRound(request.user.id, poolId, roundId);
  }

  @Delete('pools/:poolId/rounds/:roundId')
  disableRound(@Req() request: AuthenticatedRequest, @Param('poolId') poolId: string, @Param('roundId') roundId: string) {
    return this.pools.disableRound(request.user.id, poolId, roundId);
  }

  @Get('pools/:poolId/rounds/:roundId/standings')
  roundStandings(
    @Req() request: AuthenticatedRequest,
    @Param('poolId') poolId: string,
    @Param('roundId') roundId: string,
  ) {
    return this.pools.roundStandings(request.user.id, poolId, roundId);
  }

}
