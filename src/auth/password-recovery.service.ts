import { BadRequestException, HttpException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { hash } from 'bcrypt';
import { createHash, randomBytes } from 'node:crypto';
import { isIP } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import type { Request } from 'express';
import { Model } from 'mongoose';
import { UsersService } from '../users/users.service.js';
import { ForgotPasswordDto, ResetPasswordDto } from './dto/password-recovery.dto.js';
import { RecoveryRateLimit } from './recovery-rate-limit.schema.js';

@Injectable()
export class PasswordRecoveryService {
  private readonly logger = new Logger(PasswordRecoveryService.name);

  constructor(
    private readonly users: UsersService,
    private readonly config: ConfigService,
    @InjectModel(RecoveryRateLimit.name) private readonly limits: Model<RecoveryRateLimit>,
  ) {}

  async forgot(dto: ForgotPasswordDto, request: Request) {
    const started = Date.now();
    const response = { message: 'Si la cuenta permite recuperar contraseña, recibirás un enlace por correo.' };
    try {
      if (!await this.allow(`forgot:ip:${this.ip(request)}`, 10)) return response;
      if (!await this.allow(`forgot:account:${dto.email}`, 3)) return response;
      const frontend = new URL(this.config.get<string>('FRONTEND_URL') ?? '');
      const apiKey = this.config.get<string>('BREVO_API_KEY');
      const senderEmail = this.config.get<string>('BREVO_SENDER_EMAIL')?.trim();
      const senderName = this.config.get<string>('BREVO_SENDER_NAME')?.trim();
      if (frontend.protocol !== 'https:' || frontend.username || frontend.password || !apiKey?.trim() || !senderEmail || !senderName) {
        throw new Error('Recovery configuration unavailable');
      }
      const token = randomBytes(32).toString('hex');
      const tokenHash = this.digest(token);
      const user = await this.users.setPasswordReset(dto.email, tokenHash, new Date(Date.now() + 15 * 60_000));
      if (!user) return response;
      frontend.search = '';
      frontend.hash = `/reset-password?token=${token}`;
      if (!frontend.pathname.endsWith('/')) frontend.pathname += '/';
      const link = frontend.toString();
      const htmlLink = link.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/'/g, '&#39;');
      let providerStatus: number | undefined;
      try {
        const sent = await fetch('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          redirect: 'error',
          headers: { 'api-key': apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            sender: { email: senderEmail, name: senderName },
            to: [{ email: user.email }], subject: 'PredictPlay - Recuperar contraseña',
            textContent: `Usa este enlace en los próximos 15 minutos para restablecer tu contraseña:\n${link}\nSi no lo solicitaste, ignora este correo.`,
            htmlContent: `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;background-color:#080f1c;color:#f4f7fb;font-family:Arial,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#080f1c;"><tr><td align="center" style="padding:40px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background-color:#121e30;border-radius:16px;"><tr><td style="padding:32px;">
<p style="margin:0 0 28px;color:#b5ff3d;font-size:20px;font-weight:bold;">PredictPlay</p>
<h1 style="margin:0 0 16px;font-size:26px;color:#f4f7fb;">Recupera tu contraseña</h1>
<p style="margin:0 0 24px;line-height:1.6;color:#c4cddd;">Solicitaste restablecer tu contraseña. Este enlace es de un solo uso y vence en 15 minutos.</p>
<a href="${htmlLink}" style="display:inline-block;padding:16px 24px;background-color:#b5ff3d;color:#080f1c;border-radius:8px;text-decoration:none;font-weight:bold;">Restablecer contraseña</a>
<p style="margin:28px 0 0;line-height:1.6;font-size:14px;color:#c4cddd;">Si no solicitaste este cambio, ignora este correo. Tu contraseña seguirá siendo la misma.</p>
</td></tr></table></td></tr></table></body></html>`,
          }),
          signal: AbortSignal.timeout(3000),
        });
        providerStatus = sent.status;
        await sent.body?.cancel().catch(() => undefined);
        if (!sent.ok) throw new Error('Delivery failed');
      } catch (error: unknown) {
        const reason = providerStatus !== undefined ? 'provider'
          : error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError') ? 'timeout' : 'network';
        this.logger.warn(`password-recovery operation=delivery reason=${reason} status=${providerStatus ?? 'none'}`);
        await this.users.clearPasswordReset(tokenHash);
      }
    } catch {
      // Never log the request, provider response, token, email or recovery URL.
      this.logger.warn('password-recovery operation=request failed');
    } finally {
      // Equal minimum response time for missing accounts, Google-only users and mail failures.
      await delay(Math.max(0, 5000 - (Date.now() - started)));
    }
    return response;
  }

  async reset(dto: ResetPasswordDto, request: Request) {
    if (!await this.allow(`reset:ip:${this.ip(request)}`, 10)) {
      throw new HttpException('Demasiados intentos; vuelve a intentarlo más tarde', 429);
    }
    if (!await this.allow(`reset:token:${dto.token}`, 5)) {
      throw new HttpException('Demasiados intentos; vuelve a intentarlo más tarde', 429);
    }
    if (Buffer.byteLength(dto.password, 'utf8') > 72) {
      throw new BadRequestException('La contraseña no debe superar 72 bytes');
    }
    const passwordHash = await hash(dto.password, 12);
    if (!await this.users.resetPassword(this.digest(dto.token), passwordHash)) {
      throw new BadRequestException('El enlace no es válido o ha expirado');
    }
    return { message: 'Contraseña actualizada. Inicia sesión con tu nueva contraseña.' };
  }

  private digest(value: string) {
    return createHash('sha256').update(value).digest('hex');
  }

  private ip(request: Request) {
    // Vercel overwrites this header. Never trust forwarded headers outside Vercel.
    const forwarded = this.config.get<string>('VERCEL') === '1'
      ? request.get('x-vercel-forwarded-for') : undefined;
    const address = forwarded && isIP(forwarded) ? forwarded : request.socket.remoteAddress ?? 'unknown';
    return address.startsWith('::ffff:') ? address.slice(7) : address;
  }

  private async allow(scope: string, maximum: number) {
    const windowMs = 15 * 60_000;
    const bucket = Math.floor(Date.now() / windowMs);
    const id = this.digest(`${scope}:${bucket}`);
    try {
      const entry = await this.limits.findOneAndUpdate({ _id: id }, {
        $inc: { count: 1 },
        $setOnInsert: { expiresAt: new Date((bucket + 2) * windowMs) },
      }, { upsert: true, new: true }).exec();
      return entry !== null && entry.count <= maximum;
    } catch {
      // Fail closed, including concurrent first insertion; no sensitive error details.
      this.logger.warn('password-recovery operation=rate-limit failed');
      return false;
    }
  }
}
