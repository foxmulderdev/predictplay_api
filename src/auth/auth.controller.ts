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
  register(
    @Body() dto: RegisterDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.auth.register(dto, response);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.auth.login(dto, response);
  }

  @Post('google')
  @HttpCode(HttpStatus.OK)
  googleLogin(
    @Body() dto: GoogleLoginDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.auth.googleLogin(dto, response);
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  logout(@Res({ passthrough: true }) response: Response) {
    this.auth.logout(response);
  }

  @Get('me')
  @UseGuards(AuthGuard)
  me(@Req() request: AuthenticatedRequest) {
    return request.user;
  }
}
