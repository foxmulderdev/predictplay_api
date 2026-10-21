import { Body, Controller, Get, Header, HttpCode, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard, type AuthenticatedRequest } from '../auth/guards/auth.guard.js';
import { CustomPushService } from './custom-push.service.js';
import { CustomPushRecipientsDto, CustomPushScopeDto, SendCustomPushDto } from './dto/custom-push.dto.js';

@Controller('push/custom')
@UseGuards(AuthGuard)
export class CustomPushController {
  constructor(private readonly custom: CustomPushService) {}

  @Get('pools/:poolId/recipients')
  @Header('Cache-Control', 'no-store')
  recipients(@Req() req: AuthenticatedRequest, @Param('poolId') poolId: string, @Query() dto: CustomPushRecipientsDto) {
    return this.custom.recipients(req.user.id, poolId, dto);
  }

  @Get('recipients')
  @Header('Cache-Control', 'no-store')
  count(@Req() req: AuthenticatedRequest, @Query() dto: CustomPushScopeDto) {
    return this.custom.count(req.user.id, dto);
  }

  @Post()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  send(@Req() req: AuthenticatedRequest, @Body() dto: SendCustomPushDto) {
    return this.custom.send(req.user.id, dto);
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  status(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.custom.status(req.user.id, id);
  }
}
