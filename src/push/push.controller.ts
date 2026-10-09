import { Body, Controller, Delete, ForbiddenException, Get, HttpCode, Param, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import type { AuthenticatedRequest } from '../auth/guards/auth.guard.js';
import { DeletePushSubscriptionDto, RegisterPushSubscriptionDto } from './dto/push-subscription.dto.js';
import { PushCronGuard } from './push-cron.guard.js';
import { PushService } from './push.service.js';

@Controller()
export class PushController {
  constructor(private readonly push: PushService) {}

  @Get('pools/:poolId/push/participants')
  @UseGuards(AuthGuard)
  participants(@Req() request: AuthenticatedRequest, @Param('poolId') poolId: string) {
    return this.push.pushParticipants(request.user, poolId);
  }

  @Post('pools/:poolId/participants/:userId/push-test')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  test(@Req() request: AuthenticatedRequest, @Param('poolId') poolId: string, @Param('userId') userId: string) {
    return this.push.sendTest(request.user, poolId, userId);
  }

  @Post('push/subscriptions')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  register(@Req() request: AuthenticatedRequest, @Body() dto: RegisterPushSubscriptionDto) {
    // iPadOS desktop-mode UAs require the client's touch-capability detection.
    if (/iPhone|iPad|iPod/i.test(request.headers['user-agent'] ?? '')) {
      throw new ForbiddenException('Web Push no está disponible en iOS');
    }
    return this.push.register(request.user.id, dto);
  }

  @Delete('push/subscriptions')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  async remove(@Req() request: AuthenticatedRequest, @Body() dto: DeletePushSubscriptionDto) {
    await this.push.remove(request.user.id, dto.endpoint);
  }

  @Post('internal/push/pending-predictions')
  @HttpCode(200)
  @UseGuards(PushCronGuard)
  run() {
    return this.push.sendPendingReminders();
  }
}
