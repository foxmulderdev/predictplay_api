import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { compare, hash } from 'bcrypt';
import { randomBytes } from 'node:crypto';
import type { CookieOptions, Response } from 'express';
import { toPublicUser } from '../users/schemas/user.schema';
import type { UserDocument } from '../users/schemas/user.schema';
import { UsersService } from '../users/users.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';

export const SESSION_COOKIE = 'tino_session';

@Injectable()
export class AuthService {
  // Also perform bcrypt comparison when the email does not exist.
  private readonly dummyHash = hash(randomBytes(32).toString('hex'), 12);

  constructor(
    private readonly users: UsersService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  private get cookieOptions(): CookieOptions {
    const isProduction = this.config.get<string>('NODE_ENV') === 'production';
    return {
      httpOnly: true,
      sameSite: isProduction ? 'none' : 'lax',
      secure: isProduction,
      path: '/',
    };
  }

  async register(dto: RegisterDto, response: Response) {
    if (Buffer.byteLength(dto.password, 'utf8') > 72) {
      throw new BadRequestException('La contraseña no debe superar 72 bytes');
    }
    if (await this.users.findByEmail(dto.email)) {
      throw new ConflictException('El email ya está registrado');
    }
    const passwordHash = await hash(dto.password, 12);
    const user = await this.users.create(dto.name, dto.email, passwordHash);
    return this.createSession(user, response);
  }

  async login(dto: LoginDto, response: Response) {
    const user = await this.users.findByEmail(dto.email);
    const matches = await compare(
      dto.password,
      user?.passwordHash ?? (await this.dummyHash),
    );
    if (!user || !matches || Buffer.byteLength(dto.password, 'utf8') > 72) {
      throw new UnauthorizedException('Credenciales incorrectas');
    }
    return this.createSession(user, response);
  }

  logout(response: Response) {
    response.clearCookie(SESSION_COOKIE, this.cookieOptions);
  }

  private async createSession(user: UserDocument, response: Response) {
    const token = await this.jwt.signAsync({
      sub: user._id.toString(),
      email: user.email,
    });
    response.cookie(SESSION_COOKIE, token, this.cookieOptions);
    return { user: toPublicUser(user), token };
  }
}
