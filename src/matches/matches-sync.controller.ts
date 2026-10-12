import { Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { PushCronGuard } from '../push/push-cron.guard.js';
import { MatchesService } from './matches.service.js';

@Controller('internal/matches')
@UseGuards(PushCronGuard)
export class MatchesSyncController {
  constructor(private readonly matches: MatchesService) {}

  @Post('sync-started')
  @HttpCode(200)
  run() {
    return this.matches.initializeStartedMatches();
  }
}
