import { Body, Controller, Get, Param, Patch, Post, UseGuards, ValidationPipe } from '@nestjs/common';
import { AuthGuard } from '../auth/guards/auth.guard';
import { AdminGuard } from '../auth/guards/admin.guard';
import { CreateLeagueDto } from './dto/create-league.dto';
import { UpdateLeagueDto } from './dto/update-league.dto';
import { LeaguesService } from './leagues.service';

@Controller()
@UseGuards(AuthGuard)
export class LeaguesController {
  constructor(private readonly leagues: LeaguesService) {}

  @Get('leagues')
  findAll() {
    return this.leagues.findAll();
  }

  @Post('leagues')
  @UseGuards(AdminGuard)
  create(@Body() dto: CreateLeagueDto) {
    return this.leagues.create(dto);
  }

  @Get('leagues/:id')
  findOne(@Param('id') id: string) {
    return this.leagues.findOne(id);
  }

  @Patch('leagues/:id')
  @UseGuards(AdminGuard)
  update(
    @Param('id') id: string,
    @Body(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }))
    dto: UpdateLeagueDto,
  ) {
    return this.leagues.update(id, dto);
  }
}

