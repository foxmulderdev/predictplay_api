import { Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { FootballSyncService } from './football-sync.service.js';
import { FootballSyncCronGuard } from './football-sync-cron.guard.js';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import { AdminGuard } from '../auth/guards/admin.guard.js';
import { ImportRoundFixturesDto } from './dto/fixture-sync.dto.js';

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
  @UseGuards(AuthGuard, AdminGuard)
  @HttpCode(200)
  runAsAdmin() {
    return this.footballSync.run();
  }

  @Get('admin/rounds/:roundId/football-sync/preview')
  @UseGuards(AuthGuard, AdminGuard)
  getRoundPreview(
    @Param('roundId') roundId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.footballSync.previewRoundFixtures(roundId, from, to);
  }

  @Post('admin/rounds/:roundId/football-sync/import')
  @UseGuards(AuthGuard, AdminGuard)
  @HttpCode(200)
  importRoundFixtures(
    @Param('roundId') roundId: string,
    @Body() dto: ImportRoundFixturesDto,
  ) {
    return this.footballSync.importRoundFixtures(roundId, dto);
  }
}
