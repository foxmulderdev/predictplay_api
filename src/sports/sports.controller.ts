import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/guards/auth.guard';
import { AdminGuard } from '../auth/guards/admin.guard';
import { CreateSportDto } from './dto/create-sport.dto';
import { SportsService } from './sports.service';

@Controller()
@UseGuards(AuthGuard)
export class SportsController {
  constructor(private readonly sports: SportsService) {}

  @Get('sports')
  findAll() {
    return this.sports.findAll();
  }

  @Post('sports')
  @UseGuards(AdminGuard)
  create(@Body() dto: CreateSportDto) {
    return this.sports.create(dto);
  }
}

