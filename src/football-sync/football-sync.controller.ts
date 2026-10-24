import { Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { FootballSyncService } from './football-sync.service.js';
import { FootballSyncCronGuard } from './football-sync-cron.guard.js';

@Controller()
export class FootballSyncController {
  constructor(private readonly footballSync: FootballSyncService) {}

  @Get('cron/football-sync')
  @UseGuards(FootballSyncCronGuard)
  @HttpCode(200)
  run() {
    return this.footballSync.run();
  }

  @Post('admin/football-sync')
  @HttpCode(200)
  runAsAdmin() {
    return this.footballSync.run();
  }
}
