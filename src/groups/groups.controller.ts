import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/guards/auth.guard';
import type { AuthenticatedRequest } from '../auth/guards/auth.guard';
import { CreateGroupDto } from './dto/create-group.dto';
import { JoinGroupDto } from './dto/join-group.dto';
import { GroupsService } from './groups.service';

@Controller('groups')
@UseGuards(AuthGuard)
export class GroupsController {
  constructor(private readonly groups: GroupsService) {}

  @Post()
  create(@Req() request: AuthenticatedRequest, @Body() dto: CreateGroupDto) {
    return this.groups.create(request.user.id, dto);
  }

  @Get()
  findMine(@Req() request: AuthenticatedRequest) {
    return this.groups.findMine(request.user.id);
  }

  @Post('join')
  join(@Req() request: AuthenticatedRequest, @Body() dto: JoinGroupDto) {
    return this.groups.join(request.user.id, dto.inviteCode);
  }

  @Get(':id')
  findOne(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.groups.findOne(request.user.id, id);
  }

  @Get(':id/members')
  findMembers(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.groups.findMembers(request.user.id, id);
  }
}
