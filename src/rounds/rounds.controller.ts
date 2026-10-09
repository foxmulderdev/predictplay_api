import { Body, Controller, Get, Param, Patch, Post, UseGuards, ValidationPipe } from '@nestjs/common';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import { AdminGuard } from '../auth/guards/admin.guard.js';
import { CreateRoundDto } from './dto/create-round.dto.js';
import { UpdateRoundDto } from './dto/update-round.dto.js';
import { RoundsService } from './rounds.service.js';

@Controller()
@UseGuards(AuthGuard)
export class RoundsController {
  constructor(private readonly rounds: RoundsService) {}

  @Get('seasons/:seasonId/rounds')
  findAll(@Param('seasonId') seasonId: string) {
    return this.rounds.findAll(seasonId);
  }

  @Post('seasons/:seasonId/rounds')
  @UseGuards(AdminGuard)
  create(@Param('seasonId') seasonId: string, @Body() dto: CreateRoundDto) {
    return this.rounds.create(seasonId, dto);
  }

  @Get('rounds/:id')
  findOne(@Param('id') id: string) {
    return this.rounds.findOne(id);
  }

  @Patch('rounds/:id')
  @UseGuards(AdminGuard)
  update(
    @Param('id') id: string,
    @Body(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
    dto: UpdateRoundDto,
  ) {
    return this.rounds.update(id, dto);
  }
}

