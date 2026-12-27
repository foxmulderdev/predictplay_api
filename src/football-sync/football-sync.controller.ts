import { SeasonCalendarService } from './season-calendar.service.js';
import { Body, Controller, Get, HttpCode, Param, Post, Query, UseGuards } from '@nestjs/common';
import { FootballSyncService } from './football-sync.service.js';
import { FootballSyncCronGuard } from './football-sync-cron.guard.js';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import { AdminGuard } from '../auth/guards/admin.guard.js';
import { CalendarImportDto, CalendarLinksDto, ImportRoundFixturesDto } from './dto/fixture-sync.dto.js';

@Controller()
export class FootballSyncController {
  constructor(
    private readonly footballSync: FootballSyncService,
    private readonly calendar: SeasonCalendarService,
  ) {}

  @Get('admin/seasons/:seasonId/calendar/preview')
  @UseGuards(AuthGuard, AdminGuard)
  previewCalendar(@Param('seasonId') id: string) {
    return this.calendar.preview(id);
  }

  @Post('admin/seasons/:seasonId/calendar/team-links')
  @UseGuards(AuthGuard, AdminGuard)
  linkCalendarTeams(@Param('seasonId') id: string, @Body() dto: CalendarLinksDto) {
    return this.calendar.linkTeams(id, dto);
  }

  @Post('admin/seasons/:seasonId/calendar/import')
  @UseGuards(AuthGuard, AdminGuard)
  importCalendar(@Param('seasonId') id: string, @Body() dto: CalendarImportDto) {
    return this.calendar.importCalendar(id, dto.version);
  }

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

  @Get('admin/football-sync/season-suggestions')
  @UseGuards(AuthGuard, AdminGuard)
  seasonSuggestions() {
    return this.footballSync.seasonSuggestions();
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
