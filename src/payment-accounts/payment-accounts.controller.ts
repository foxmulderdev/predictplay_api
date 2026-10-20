import { Body, Controller, Delete, Get, Header, HttpCode, Param, Put, Req, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import type { AuthenticatedRequest } from '../auth/guards/auth.guard.js';
import { PaymentAccountsService } from './payment-accounts.service.js';
import { PutPaymentAccountDto } from './put-payment-account.dto.js';

@Controller()
@UseGuards(AuthGuard)
export class PaymentAccountsController {
  constructor(private readonly accounts: PaymentAccountsService) {}

  @Get('profile/payment-account')
  async get(@Req() req: AuthenticatedRequest, @Res() res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    res.json(await this.accounts.get(req.user.id));
  }

  @Put('profile/payment-account')
  @Header('Cache-Control', 'no-store')
  put(@Req() req: AuthenticatedRequest, @Body() dto: PutPaymentAccountDto) {
    return this.accounts.put(req.user.id, dto);
  }

  @Delete('profile/payment-account')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  remove(@Req() req: AuthenticatedRequest) {
    return this.accounts.remove(req.user.id);
  }

  @Get('pools/:poolId/payment-account')
  async forPool(@Req() req: AuthenticatedRequest, @Param('poolId') poolId: string, @Res() res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    res.json(await this.accounts.forPool(req.user.id, poolId));
  }
}
