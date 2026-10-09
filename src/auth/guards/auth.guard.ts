import { Injectable, UnauthorizedException } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { isObjectIdOrHexString } from 'mongoose';
import { toPublicUser } from '../../users/schemas/user.schema.js';
import { UsersService } from '../../users/users.service.js';
import { SESSION_COOKIE } from '../auth.service.js';

export type AuthenticatedRequest = Request & {
  user: ReturnType<typeof toPublicUser>;
};

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly users: UsersService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const cookies = request.cookies as Record<string, unknown> | undefined;
    const bearerToken = /^Bearer +([A-Za-z0-9._~+/-]+=*)$/i.exec(
      request.headers.authorization ?? '',
    )?.[1];
    const token = bearerToken ?? cookies?.[SESSION_COOKIE];
    if (typeof token !== 'string' || !token) {
      throw new UnauthorizedException();
    }

    let payload: { sub?: unknown; email?: unknown; exp?: unknown };
    try {
      payload = await this.jwt.verifyAsync<typeof payload>(token);
    } catch {
      throw new UnauthorizedException();
    }
    if (
      !payload ||
      typeof payload.sub !== 'string' ||
      !isObjectIdOrHexString(payload.sub) ||
      typeof payload.email !== 'string' ||
      typeof payload.exp !== 'number'
    ) {
      throw new UnauthorizedException();
    }
    const user = await this.users.findById(payload.sub);
    if (!user) {
      throw new UnauthorizedException();
    }
    request.user = toPublicUser(user);
    return true;
  }
}
