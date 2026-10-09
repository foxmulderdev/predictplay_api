import { Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';

@Injectable()
export class PushCronGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext) {
    const secret = this.config.get<string>('PUSH_CRON_SECRET');
    if (!secret || secret.length < 32) {
      throw new ServiceUnavailableException('La ejecución push no está configurada');
    }
    const request = context.switchToHttp().getRequest<Request>();
    const supplied = /^Bearer (\S+)$/i.exec(request.headers.authorization ?? '')?.[1];
    if (!supplied || !timingSafeEqual(
      createHash('sha256').update(secret).digest(),
      createHash('sha256').update(supplied).digest(),
    )) {
      throw new UnauthorizedException();
    }
    return true;
  }
}
