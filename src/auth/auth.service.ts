import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { compare, hash } from 'bcrypt';
import { randomBytes } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import type { TokenPayload } from 'google-auth-library';
import { isEmail } from 'class-validator';
import type { Request, Response } from 'express';
import { UsersService } from '../users/users.service.js';
import { LoginDto } from './dto/login.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { GoogleLoginDto } from './dto/google-login.dto.js';
import { SessionsService } from './sessions.service.js';

@Injectable()
export class AuthService {
  // Also perform bcrypt comparison when the email does not exist.
  private readonly dummyHash = hash(randomBytes(32).toString('hex'), 12);
  private readonly googleClient = new OAuth2Client();

  constructor(
    private readonly users: UsersService,
    private readonly sessions: SessionsService,
    private readonly config: ConfigService,
  ) {}

  async register(dto: RegisterDto, request: Request, response: Response) {
    if (Buffer.byteLength(dto.password, 'utf8') > 72) {
      throw new BadRequestException('La contraseña no debe superar 72 bytes');
    }
    if (await this.users.findByEmail(dto.email)) {
      throw new ConflictException('El email ya está registrado');
    }
    const passwordHash = await hash(dto.password, 12);
    const user = await this.users.create(dto.name, dto.email, passwordHash);
    return this.sessions.create(user, dto.sessionMode ?? 'standard', request, response);
  }

  async login(dto: LoginDto, request: Request, response: Response) {
    const user = await this.users.findByEmail(dto.email);
    const matches = await compare(
      dto.password,
      user?.passwordHash ?? (await this.dummyHash),
    );
    if (!user || !user.passwordHash || !matches || Buffer.byteLength(dto.password, 'utf8') > 72) {
      throw new UnauthorizedException('Credenciales incorrectas');
    }
    return this.sessions.create(user, dto.sessionMode ?? 'standard', request, response);
  }

  logout(request: Request, response: Response) {
    return this.sessions.logout(request, response);
  }

  refresh(request: Request, response: Response) {
    return this.sessions.refresh(request, response);
  }

  async googleLogin(dto: GoogleLoginDto, request: Request, response: Response) {
    const audience = this.config.getOrThrow<string>('GOOGLE_CLIENT_ID').trim();
    if (!audience) throw new Error('GOOGLE_CLIENT_ID no está configurado');
    let payload: TokenPayload | undefined;
    try {
      const ticket = await this.googleClient.verifyIdToken({
        idToken: dto.credential,
        audience,
      });
      payload = ticket.getPayload();
    } catch {
      throw new UnauthorizedException('Credencial Google inválida');
    }
    if (
      !payload ||
      typeof payload.sub !== 'string' || !payload.sub.trim() ||
      typeof payload.email !== 'string' || !isEmail(payload.email) ||
      payload.email_verified !== true
    ) {
      throw new UnauthorizedException('La identidad Google requiere un email verificado');
    }
    const name = typeof payload.name === 'string' && payload.name.trim()
      ? payload.name.trim()
      : payload.email;
    const user = await this.users.findOrCreateGoogleUser(name, payload.email, payload.sub);
    return this.sessions.create(user, dto.sessionMode ?? 'standard', request, response);
  }
}
