import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards, ValidationPipe } from '@nestjs/common';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import { AdminGuard } from '../auth/guards/admin.guard.js';
import { CreateSeasonDto } from './dto/create-season.dto.js';
import { AddSeasonTeamDto } from './dto/add-season-team.dto.js';
import { UpdateSeasonDto } from './dto/update-season.dto.js';
import { SeasonsService } from './seasons.service.js';

@Controller()
@UseGuards(AuthGuard)
export class SeasonsController {
  constructor(private readonly seasons: SeasonsService) {}

  @Get('seasons')
  findAll() {
    return this.seasons.findAll();
  }

  @Post('seasons')
  @UseGuards(AdminGuard)
  create(@Body() dto: CreateSeasonDto) {
    return this.seasons.create(dto);
  }

  @Get('seasons/:id')
  findOne(@Param('id') id: string) {
    return this.seasons.findOne(id);
  }

  @Get('seasons/:id/teams')
  findTeams(@Param('id') id: string) {
    return this.seasons.findTeams(id);
  }

  @Post('seasons/:id/teams')
  @UseGuards(AdminGuard)
  addTeam(@Param('id') id: string, @Body() dto: AddSeasonTeamDto) {
    return this.seasons.addTeam(id, dto);
  }

  @Delete('seasons/:id/teams/:teamId')
  @UseGuards(AdminGuard)
  removeTeam(@Param('id') id: string, @Param('teamId') teamId: string) {
    return this.seasons.removeTeam(id, teamId);
  }

  @Patch('seasons/:id')
  @UseGuards(AdminGuard)
  update(
    @Param('id') id: string,
    @Body(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
    dto: UpdateSeasonDto,
  ) {
    return this.seasons.update(id, dto);
  }
}

