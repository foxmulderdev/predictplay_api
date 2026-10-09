import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards, ValidationPipe } from '@nestjs/common';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import { AdminGuard } from '../auth/guards/admin.guard.js';
import { CreateTeamDto } from './dto/create-team.dto.js';
import { UpdateTeamDto } from './dto/update-team.dto.js';
import { TeamsService } from './teams.service.js';

@Controller()
@UseGuards(AuthGuard)
export class TeamsController {
  constructor(private readonly teams: TeamsService) {}

  @Get('teams')
  findAll(@Query('leagueId') leagueId?: string) {
    return this.teams.findAll(leagueId);
  }

  @Post('teams')
  @UseGuards(AdminGuard)
  create(@Body() dto: CreateTeamDto) {
    return this.teams.create(dto);
  }

  @Get('teams/:id')
  findOne(@Param('id') id: string) {
    return this.teams.findOne(id);
  }

  @Patch('teams/:id')
  @UseGuards(AdminGuard)
  update(
    @Param('id') id: string,
    @Body(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
    dto: UpdateTeamDto,
  ) {
    return this.teams.update(id, dto);
  }
}

