import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import type { AuthenticatedRequest } from '../auth/guards/auth.guard.js';
import { HomeService } from './home.service.js';
@Controller('home')
@UseGuards(AuthGuard)
export class HomeController { constructor(private readonly home: HomeService) {} @Get() get(@Req() req: AuthenticatedRequest) { return this.home.get(req.user.id); } }
