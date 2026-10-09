import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { toObjectId, rethrowDuplicate } from '../common/catalog.utils.js';

import { CreateTeamDto } from './dto/create-team.dto.js';
import { UpdateTeamDto } from './dto/update-team.dto.js';
import { Team, toPublicTeam } from './schemas/team.schema.js';
import { LeaguesService } from '../leagues/leagues.service.js';

@Injectable()
export class TeamsService {
  constructor(
    @InjectModel(Team.name) private readonly items: Model<Team>,
    private readonly leagues: LeaguesService,
  ) {}

  async create(dto: CreateTeamDto) {
    const league = await this.leagues.requireOne(dto.leagueId);
    try {
      const item = await this.items.create({ ...dto, leagueId: league._id });
      return toPublicTeam(item);
    } catch (error: unknown) {
      rethrowDuplicate(error);
    }
  }

  async findAll(leagueId?: string) {
    const filter = leagueId ? { leagueId: toObjectId(leagueId) } : {};
    const items = await this.items.find(filter).sort({ name: 1, _id: 1 }).exec();
    return items.map(toPublicTeam);
  }

  async findOne(id: string) {
    return toPublicTeam(await this.requireOne(id));
  }

  async update(id: string, dto: UpdateTeamDto) {
    const current = await this.requireOne(id);
    const leagueId = dto.leagueId ? (await this.leagues.requireOne(dto.leagueId))._id : current.leagueId;
    if (dto.leagueId || dto.slug) {
      const duplicate = await this.items.exists({ leagueId, slug: dto.slug ?? current.slug, _id: { $ne: current._id } });
      if (duplicate) throw new ConflictException('Ya existe un equipo con esa liga y slug');
    }
    const item = await this.items.findByIdAndUpdate(
      current._id,
      { $set: { ...dto, leagueId } },
      { new: true, runValidators: true },
    ).exec();
    if (!item) throw new NotFoundException('Team no encontrado');
    return toPublicTeam(item);
  }

  async requireOne(id: string) {
    const item = await this.items.findById(toObjectId(id)).exec();
    if (!item) throw new NotFoundException('Team no encontrado');
    return item;
  }

  async findByIds(ids: Types.ObjectId[]) {
    const items = await this.items.find({ _id: { $in: ids } }).sort({ name: 1, _id: 1 }).exec();
    return items.map(toPublicTeam);
  }
}

