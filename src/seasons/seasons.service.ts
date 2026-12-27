import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { toObjectId, rethrowDuplicate, validateDateRange } from '../common/catalog.utils.js';
import { LeaguesService } from '../leagues/leagues.service.js';
import { TeamsService } from '../teams/teams.service.js';
import { CreateSeasonDto } from './dto/create-season.dto.js';
import { Season, toPublicSeason } from './schemas/season.schema.js';
import { SeasonTeam } from './schemas/season-team.schema.js';
import { AddSeasonTeamDto } from './dto/add-season-team.dto.js';
import { toPublicTeam } from '../teams/schemas/team.schema.js';
import { UpdateSeasonDto } from './dto/update-season.dto.js';
import { Match } from '../matches/schemas/match.schema.js';

@Injectable()
export class SeasonsService {
  constructor(
    @InjectModel(Season.name) private readonly items: Model<Season>,
    @InjectModel(SeasonTeam.name) private readonly seasonTeams: Model<SeasonTeam>,
    @InjectModel(Match.name) private readonly matches: Model<Match>,
    private readonly leagues: LeaguesService,
    private readonly teams: TeamsService,
  ) {}

  async create(dto: CreateSeasonDto) {
    validateDateRange(dto.startDate, dto.endDate);
    const league = await this.leagues.requireOne(dto.leagueId);
    if (dto.goalApi && league.slug !== 'liga-mx' && league.name.trim().toLowerCase() !== 'liga mx') {
      throw new BadRequestException('El calendario seleccionado corresponde a Liga MX');
    }
    try {
      const item = await this.items.create({ ...dto, leagueId: league._id });
      return toPublicSeason(item);
    } catch (error: unknown) {
      rethrowDuplicate(error);
    }
  }

  async findAll() {
    const items = await this.items.find().sort({ name: 1, _id: 1 }).exec();
    return items.map(toPublicSeason);
  }

  async findOne(id: string) {
    return toPublicSeason(await this.requireOne(id));
  }

  async update(id: string, dto: UpdateSeasonDto) {
    const current = await this.requireOne(id);
    const leagueId = dto.leagueId
      ? (await this.leagues.requireOne(dto.leagueId))._id
      : current.leagueId;
    if (current.goalApi && !leagueId.equals(current.leagueId)) {
      throw new BadRequestException('No se puede cambiar la liga de una temporada vinculada.');
    }
    if (dto.leagueId || dto.slug) {
      const duplicate = await this.items.exists({
        leagueId,
        slug: dto.slug ?? current.slug,
        _id: { $ne: current._id },
      });
      if (duplicate) throw new ConflictException('Ya existe una temporada con esa liga y slug');
    }
    const startDate = dto.startDate !== undefined ? new Date(dto.startDate) : current.startDate;
    const endDate = dto.endDate !== undefined ? new Date(dto.endDate) : current.endDate;
    if (startDate && endDate && endDate < startDate) {
      throw new ConflictException('endDate debe ser posterior o igual a startDate');
    }
    try {
      const item = await this.items.findByIdAndUpdate(
        current._id,
        { $set: { ...dto, leagueId } },
        { new: true, runValidators: true },
      ).exec();
      if (!item) throw new NotFoundException('Season no encontrada');
      return toPublicSeason(item);
    } catch (error: unknown) {
      rethrowDuplicate(error);
    }
  }

  async requireOne(id: string) {
    const item = await this.items.findById(toObjectId(id)).exec();
    if (!item) throw new NotFoundException('Season no encontrado');
    return item;
  }

  async addTeam(id: string, dto: AddSeasonTeamDto) {
    const [season, team] = await Promise.all([
      this.requireOne(id),
      this.teams.requireOne(dto.teamId),
    ]);
    if (!team.leagueId || !team.leagueId.equals(season.leagueId)) {
      throw new BadRequestException('El equipo debe pertenecer a la liga de la temporada');
    }
    try {
      await this.seasonTeams.create({ seasonId: season._id, teamId: team._id });
      return toPublicTeam(team);
    } catch (error: unknown) {
      rethrowDuplicate(error);
    }
  }

  async findTeams(id: string) {
    const season = await this.requireOne(id);
    const memberships = await this.seasonTeams
      .find({ seasonId: season._id })
      .select('teamId')
      .exec();
    return this.teams.findByIds(memberships.map((item) => item.teamId));
  }

  async removeTeam(id: string, teamId: string) {
    const [season, team] = await Promise.all([
      this.requireOne(id),
      this.teams.requireOne(teamId),
    ]);
    const association = await this.seasonTeams.findOne({ seasonId: season._id, teamId: team._id }).exec();
    if (!association) throw new NotFoundException('El equipo no está asociado a la temporada');
    const matchExists = await this.matches.exists({
      seasonId: season._id,
      $or: [{ homeTeamId: team._id }, { awayTeamId: team._id }],
    });
    if (matchExists) {
      throw new ConflictException('No se puede quitar el equipo porque tiene partidos registrados en esta temporada.');
    }
    await this.seasonTeams.deleteOne({ _id: association._id }).exec();
    return { deleted: true };
  }

  async requireTeams(seasonId: Types.ObjectId, teamIds: Types.ObjectId[]) {
    const count = await this.seasonTeams.countDocuments({
      seasonId,
      teamId: { $in: teamIds },
    }).exec();
    if (count !== teamIds.length) {
      throw new BadRequestException('Ambos equipos deben pertenecer a la temporada');
    }
  }
}

