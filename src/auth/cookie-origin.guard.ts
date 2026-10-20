import { ForbiddenException, Injectable } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';

@Injectable()
export class CookieOriginGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  assertAllowed(request: Request) {
    const origin = request.headers.origin;
    const allowed = this.config.getOrThrow<string>('CORS_ORIGINS').split(',')
      .map(value => value.trim().replace(/\/+$/, '')).filter(Boolean)
      .map(value => new URL(value).origin);
    // Strict Origin validation is the CSRF barrier, including login CSRF.
    // Never infer trust from Host or forwarded headers in the serverless proxy.
    if (!origin || !allowed.includes(origin) || origin === 'null' ||
      request.headers['sec-fetch-site'] === 'none') {
      throw new ForbiddenException('Origen no autorizado');
    }
  }

  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request>();
    this.assertAllowed(request);
    if (!request.is('application/json')) throw new ForbiddenException('Se requiere application/json');
    return true;
  }
}
