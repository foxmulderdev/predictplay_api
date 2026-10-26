import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards, ValidationPipe } from '@nestjs/common';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import { AdminGuard } from '../auth/guards/admin.guard.js';
import { CreateMatchDto } from './dto/create-match.dto.js';
import { MatchesService } from './matches.service.js';
import { UpdateMatchDto } from './dto/update-match.dto.js';
import { UpdateMatchStatusDto } from './dto/update-match-status.dto.js';
import { UpdateMatchResultDto } from './dto/update-match-result.dto.js';

@Controller()
@UseGuards(AuthGuard)
export class MatchesController {
  constructor(private readonly matches: MatchesService) {}

  @Get('rounds/:roundId/matches')
  findAll(@Param('roundId') roundId: string) {
    return this.matches.findAll(roundId);
  }

  @Get('seasons/:seasonId/matches')
  @UseGuards(AdminGuard)
  findBySeasonAndTeam(@Param('seasonId') seasonId: string, @Query('teamId') teamId: string) {
    return this.matches.findBySeasonAndTeam(seasonId, teamId);
  }

  @Post('rounds/:roundId/matches')
  @UseGuards(AdminGuard)
  create(@Param('roundId') roundId: string, @Body() dto: CreateMatchDto) {
    return this.matches.create(roundId, dto);
  }

  @Get('matches/:id')
  findOne(@Param('id') id: string) {
    return this.matches.findOne(id);
  }

  @Patch('matches/:id')
  @UseGuards(AdminGuard)
  update(@Param('id') id: string, @Body(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true })) dto: UpdateMatchDto) {
    return this.matches.update(id, dto);
  }

  @Patch('matches/:id/status')
  @UseGuards(AdminGuard)
  updateStatus(@Param('id') id: string, @Body(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true })) dto: UpdateMatchStatusDto) {
    return this.matches.updateStatus(id, dto.status);
  }

  @Patch('matches/:id/result')
  @UseGuards(AdminGuard)
  updateResult(@Param('id') id: string, @Body(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true })) dto: UpdateMatchResultDto) {
    return this.matches.updateResult(id, dto);
  }

  @Patch('matches/:id/result/reset')
  @UseGuards(AdminGuard)
  resetResult(@Param('id') id: string) {
    return this.matches.resetResult(id);
  }

}

