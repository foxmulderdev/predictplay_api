import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import type { JwtSignOptions } from '@nestjs/jwt';
import { UsersModule } from '../users/users.module.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { AuthGuard } from './guards/auth.guard.js';
import { AdminGuard } from './guards/admin.guard.js';
import { MongooseModule } from '@nestjs/mongoose';
import { PasswordRecoveryService } from './password-recovery.service.js';
import { RecoveryRateLimit, RecoveryRateLimitSchema } from './recovery-rate-limit.schema.js';
import { AuthSession, AuthSessionSchema, RefreshToken, RefreshTokenSchema } from './session.schema.js';
import { SessionsService } from './sessions.service.js';
import { CookieOriginGuard } from './cookie-origin.guard.js';

@Module({
  imports: [
    ConfigModule,
    UsersModule,
    MongooseModule.forFeature([
      { name: RecoveryRateLimit.name, schema: RecoveryRateLimitSchema },
      { name: AuthSession.name, schema: AuthSessionSchema },
      { name: RefreshToken.name, schema: RefreshTokenSchema },
    ]),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
        signOptions: {
          algorithm: 'HS256' as const,
          expiresIn:
            config.getOrThrow<NonNullable<JwtSignOptions['expiresIn']>>(
              'JWT_EXPIRES_IN',
            ),
        },
        verifyOptions: { algorithms: ['HS256' as const] },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, AuthGuard, AdminGuard, PasswordRecoveryService, SessionsService, CookieOriginGuard],
  exports: [AuthGuard, AdminGuard, JwtModule, UsersModule, SessionsService, CookieOriginGuard],
})
export class AuthModule {}
