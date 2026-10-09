import { Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import type { AuthenticatedRequest } from '../auth/guards/auth.guard.js';
import { PoolInvitesService } from './pool-invites.service.js';

@Controller()
export class PoolInvitesController {
  constructor(private readonly invites: PoolInvitesService) {}

  @Post('pools/:poolId/invite')
  @UseGuards(AuthGuard)
  create(@Req() request: AuthenticatedRequest, @Param('poolId') poolId: string) {
    return this.invites.create(request.user.id, poolId);
  }

  @Get('invites/:token')
  findOne(@Param('token') token: string) {
    return this.invites.findOne(token);
  }

  @Post('invites/:token/accept')
  @UseGuards(AuthGuard)
  accept(@Req() request: AuthenticatedRequest, @Param('token') token: string) {
    return this.invites.accept(request.user.id, token);
  }
}
