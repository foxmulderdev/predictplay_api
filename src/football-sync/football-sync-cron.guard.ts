import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';

@Injectable()
export class FootballSyncCronGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext) {
    const secret = this.config.get<string>('CRON_SECRET')?.trim();
    const supplied = /^Bearer (\S+)$/.exec(context.switchToHttp().getRequest<Request>().headers.authorization ?? '')?.[1];
    if (!secret || !supplied || !timingSafeEqual(
      createHash('sha256').update(secret).digest(), createHash('sha256').update(supplied).digest(),
    )) throw new UnauthorizedException();
    return true;
  }
}
