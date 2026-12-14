import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { createHash, randomBytes } from 'node:crypto';
import { type Connection, Model, Types } from 'mongoose';
import type { CookieOptions, Request, Response } from 'express';
import { UsersService } from '../users/users.service.js';
import { toPublicUser } from '../users/schemas/user.schema.js';
import type { UserDocument } from '../users/schemas/user.schema.js';
import { AuthSession, RefreshToken } from './session.schema.js';

export const SESSION_COOKIE = 'predictplay_session';
const REFRESH_COOKIE = 'predictplay_refresh';
const HOUR_MS = 60 * 60 * 1000;
type NativeRefreshOutcome =
  | 'rotated'
  | 'refresh-cookie-absent'
  | 'refresh-cookie-malformed'
  | 'refresh-token-not-found'
  | 'refresh-token-expired'
  | 'refresh-token-reused'
  | 'session-not-found'
  | 'session-revoked'
  | 'session-expired'
  | 'user-session-invalidated';

@Injectable()
export class SessionsService {
  private readonly logger = new Logger(SessionsService.name);

  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(AuthSession.name) private readonly sessions: Model<AuthSession>,
    @InjectModel(RefreshToken.name) private readonly tokens: Model<RefreshToken>,
    private readonly users: UsersService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  private isCapacitorRequest(request: Request): boolean {
    return request.headers.origin === 'https://localhost';
  }

  private logNativeRefresh(outcome: NativeRefreshOutcome) {
    // Temporary Android session diagnostic. It never logs token or cookie values.
    this.logger.log(`[AuthRefresh] origin=https://localhost outcome=${outcome}`);
  }

  private logNativeSessionIssued(mode: 'standard' | 'persistent', expiresAt: Date) {
    // Temporary Android session diagnostic. It never logs token or cookie values.
    const maxAgeSeconds = Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000));
    this.logger.log(`[AuthSession] origin=https://localhost refreshCookie=issued sameSite=none secure=true path=/api/auth mode=${mode} maxAgeSeconds=${maxAgeSeconds}`);
  }

  private cookieOptions(path: string, crossSite = false): CookieOptions {
    const production = this.config.get<string>('NODE_ENV') === 'production';
    return { httpOnly: true, secure: production || crossSite, sameSite: crossSite ? 'none' : 'lax', path };
  }

  private digest(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }

  private refreshCookie(request: Request) {
    const cookies = request.cookies as Record<string, unknown> | undefined;
    const token = cookies?.[REFRESH_COOKIE];
    return typeof token === 'string' && /^[a-f0-9]{64}$/.test(token) ? token : null;
  }

  private refreshCookieOutcome(request: Request): Extract<NativeRefreshOutcome, 'refresh-cookie-absent' | 'refresh-cookie-malformed'> {
    const cookieHeader = request.headers.cookie;
    return typeof cookieHeader === 'string' && new RegExp(`(?:^|;\\s*)${REFRESH_COOKIE}=`).test(cookieHeader)
      ? 'refresh-cookie-malformed'
      : 'refresh-cookie-absent';
  }

  async create(user: UserDocument, mode: 'standard' | 'persistent', request: Request, response: Response) {
    await Promise.all([this.sessions.init(), this.tokens.init()]);
    const expiresAt = new Date(Date.now() + (mode === 'persistent' ? 30 * 24 : 2) * HOUR_MS);
    const refresh = randomBytes(32).toString('hex');
    const result = await this.connection.transaction(async session => {
      const [item] = await this.sessions.create([{
        userId: user._id, sessionVersion: user.sessionVersion ?? 0, mode, expiresAt,
      }], { session });
      await this.tokens.create([{
        sessionId: item._id, tokenHash: this.digest(refresh), expiresAt,
      }], { session });
      return this.access(user, item._id, expiresAt);
    });
    const crossSite = this.isCapacitorRequest(request);
    this.setCookies(response, result.token, refresh, expiresAt, result.accessExpiresAt, crossSite);
    if (crossSite) this.logNativeSessionIssued(mode, expiresAt);
    return { user: toPublicUser(user), token: result.token };
  }

  private async access(user: UserDocument, sessionId: Types.ObjectId, expiresAt: Date) {
    const expiresIn = Math.min(3600, Math.floor((expiresAt.getTime() - Date.now()) / 1000));
    if (expiresIn <= 0) throw new UnauthorizedException('Sesión expirada');
    const token = await this.jwt.signAsync({
      sub: user._id.toString(), email: user.email, sid: sessionId.toString(), sv: user.sessionVersion ?? 0,
    }, { expiresIn });
    return { token, accessExpiresAt: new Date(Date.now() + expiresIn * 1000) };
  }

  private setCookies(response: Response, access: string, refresh: string, expiresAt: Date, accessExpiresAt: Date, crossSite: boolean) {
    response.cookie(SESSION_COOKIE, access, {
      ...this.cookieOptions('/', crossSite), expires: accessExpiresAt, maxAge: Math.max(0, accessExpiresAt.getTime() - Date.now()),
    });
    response.cookie(REFRESH_COOKIE, refresh, {
      ...this.cookieOptions('/api/auth', crossSite), expires: expiresAt, maxAge: Math.max(0, expiresAt.getTime() - Date.now()),
    });
  }

  private clearCookies(response: Response, crossSite: boolean) {
    response.clearCookie(SESSION_COOKIE, this.cookieOptions('/', crossSite));
    response.clearCookie(REFRESH_COOKIE, this.cookieOptions('/api/auth', crossSite));
  }

  async refresh(request: Request, response: Response) {
    const crossSite = this.isCapacitorRequest(request);
    const previous = this.refreshCookie(request);
    if (!previous) {
      if (crossSite) this.logNativeRefresh(this.refreshCookieOutcome(request));
      throw new UnauthorizedException('Sesión inválida');
    }
    const tokenHash = this.digest(previous);
    const refresh = randomBytes(32).toString('hex');
    let rejection: Exclude<NativeRefreshOutcome, 'rotated' | 'refresh-cookie-absent' | 'refresh-cookie-malformed'> = 'refresh-token-not-found';
    const result = await this.connection.transaction(async session => {
      const token = await this.tokens.findOne({ tokenHash }).session(session).exec();
      if (!token) return null;
      if (token.expiresAt <= new Date()) {
        rejection = 'refresh-token-expired';
        return null;
      }
      // Keep consumed hashes until the absolute deadline so every replay remains detectable.
      if (token.usedAt) {
        rejection = 'refresh-token-reused';
        await this.sessions.updateOne({ _id: token.sessionId }, { $set: { revokedAt: new Date() } }, { session }).exec();
        return null;
      }
      const item = await this.sessions.findOneAndUpdate({
        _id: token.sessionId, revokedAt: null, expiresAt: { $gt: new Date() },
      }, { $inc: { rotation: 1 } }, { returnDocument: 'after', session }).exec();
      if (!item) {
        const sessionItem = await this.sessions.findById(token.sessionId).session(session).exec();
        rejection = !sessionItem ? 'session-not-found'
          : sessionItem.revokedAt ? 'session-revoked'
          : sessionItem.expiresAt <= new Date() ? 'session-expired'
          : 'refresh-token-reused';
        return null;
      }
      const user = await this.users.findById(item.userId.toString());
      if (!user || (user.sessionVersion ?? 0) !== item.sessionVersion) {
        rejection = 'user-session-invalidated';
        return null;
      }
      const consumed = await this.tokens.updateOne({ _id: token._id, usedAt: null }, {
        $set: { usedAt: new Date() },
      }, { session }).exec();
      if (!consumed.modifiedCount) {
        rejection = 'refresh-token-reused';
        await this.sessions.updateOne({ _id: item._id }, { $set: { revokedAt: new Date() } }, { session }).exec();
        return null;
      }
      await this.tokens.create([{
        sessionId: item._id, tokenHash: this.digest(refresh), expiresAt: item.expiresAt,
      }], { session });
      const access = await this.access(user, item._id, item.expiresAt);
      return { user, ...access, expiresAt: item.expiresAt };
    });
    if (!result) {
      // Throw only after commit so replay revocation cannot be rolled back.
      this.clearCookies(response, crossSite);
      if (crossSite) this.logNativeRefresh(rejection);
      throw new UnauthorizedException('Sesión inválida');
    }
    this.setCookies(response, result.token, refresh, result.expiresAt, result.accessExpiresAt, crossSite);
    if (crossSite) this.logNativeRefresh('rotated');
    return { user: toPublicUser(result.user), token: result.token };
  }

  async assertActive(sessionId: unknown, user: UserDocument) {
    if (typeof sessionId !== 'string' || !/^[a-f0-9]{24}$/i.test(sessionId) ||
      !await this.sessions.exists({
        _id: sessionId, userId: user._id, sessionVersion: user.sessionVersion ?? 0,
        revokedAt: null, expiresAt: { $gt: new Date() },
      })) throw new UnauthorizedException();
  }

  async logout(request: Request, response: Response) {
    const refresh = this.refreshCookie(request);
    if (refresh) {
      const token = await this.tokens.findOne({ tokenHash: this.digest(refresh) }).exec();
      if (token) await this.sessions.updateOne({ _id: token.sessionId }, { $set: { revokedAt: new Date() } }).exec();
    }
    const cookies = request.cookies as Record<string, unknown> | undefined;
    const access = /^Bearer +([A-Za-z0-9._~+/-]+=*)$/i.exec(request.headers.authorization ?? '')?.[1]
      ?? cookies?.[SESSION_COOKIE];
    if (typeof access === 'string') {
      let payload: { sid?: unknown; sub?: unknown } | undefined;
      try { payload = await this.jwt.verifyAsync<{ sid?: unknown; sub?: unknown }>(access); } catch { /* Expired legacy cookies may still be cleared. */ }
      if (typeof payload?.sid === 'string' && /^[a-f0-9]{24}$/i.test(payload.sid) &&
        typeof payload.sub === 'string' && /^[a-f0-9]{24}$/i.test(payload.sub)) {
        await this.sessions.updateOne({ _id: payload.sid, userId: payload.sub }, { $set: { revokedAt: new Date() } }).exec();
      }
    }
    this.clearCookies(response, this.isCapacitorRequest(request));
  }
}
