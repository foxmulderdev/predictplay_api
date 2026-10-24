import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { PasswordRecoveryService } from './password-recovery.service.js';
import { ForgotPasswordDto, ResetPasswordDto } from './dto/password-recovery.dto.js';
import { AuthService } from './auth.service.js';
import { LoginDto } from './dto/login.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { GoogleLoginDto } from './dto/google-login.dto.js';
import { AuthGuard } from './guards/auth.guard.js';
import type { AuthenticatedRequest } from './guards/auth.guard.js';
import { CookieOriginGuard } from './cookie-origin.guard.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly recovery: PasswordRecoveryService) {}

  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  forgotPassword(@Body() dto: ForgotPasswordDto, @Req() request: Request) {
    return this.recovery.forgot(dto, request);
  }

  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  resetPassword(@Body() dto: ResetPasswordDto, @Req() request: Request) {
    return this.recovery.reset(dto, request);
  }

  @Post('register')
  @UseGuards(CookieOriginGuard)
  @Header('Cache-Control', 'no-store')
  register(
    @Body() dto: RegisterDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.auth.register(dto, request, response);
  }

  @Post('login')
  @UseGuards(CookieOriginGuard)
  @Header('Cache-Control', 'no-store')
  @HttpCode(HttpStatus.OK)
  login(
    @Body() dto: LoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.auth.login(dto, request, response);
  }

  @Post('google')
  @UseGuards(CookieOriginGuard)
  @Header('Cache-Control', 'no-store')
  @HttpCode(HttpStatus.OK)
  googleLogin(
    @Body() dto: GoogleLoginDto,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.auth.googleLogin(dto, request, response);
  }

  @Post('logout')
  @UseGuards(CookieOriginGuard)
  @Header('Cache-Control', 'no-store')
  @HttpCode(HttpStatus.NO_CONTENT)
  logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    return this.auth.logout(request, response);
  }

  @Post('refresh')
  @UseGuards(CookieOriginGuard)
  @Header('Cache-Control', 'no-store')
  @HttpCode(HttpStatus.OK)
  refresh(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    return this.auth.refresh(request, response);
  }

  @Get('me')
  @UseGuards(AuthGuard)
  @Header('Cache-Control', 'no-store')
  me(@Req() request: AuthenticatedRequest) {
    return request.user;
  }
}
