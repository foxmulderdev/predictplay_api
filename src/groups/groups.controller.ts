import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/guards/auth.guard.js';
import type { AuthenticatedRequest } from '../auth/guards/auth.guard.js';
import { CreateGroupDto, RenameGroupDto } from './dto/create-group.dto.js';
import { JoinGroupDto } from './dto/join-group.dto.js';
import { GroupsService } from './groups.service.js';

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

  @Patch(':id/name')
  rename(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Body() dto: RenameGroupDto) {
    return this.groups.rename(request.user.id, id, dto.name);
  }

  @Get(':id/members')
  findMembers(@Req() request: AuthenticatedRequest, @Param('id') id: string) {
    return this.groups.findMembers(request.user.id, id, request.user.role);
  }
}
