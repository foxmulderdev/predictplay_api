import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { toObjectId, rethrowDuplicate } from '../common/catalog.utils.js';
import { SportsService } from '../sports/sports.service.js';
import { CreateLeagueDto } from './dto/create-league.dto.js';
import { UpdateLeagueDto } from './dto/update-league.dto.js';
import { League, toPublicLeague } from './schemas/league.schema.js';

@Injectable()
export class LeaguesService {
  constructor(
    @InjectModel(League.name) private readonly items: Model<League>,
    private readonly sports: SportsService,
  ) {}

  async create(dto: CreateLeagueDto) {
    const sport = await this.sports.requireOne(dto.sportId);
    try {
      const item = await this.items.create({ ...dto, sportId: sport._id });
      return toPublicLeague(item);
    } catch (error: unknown) {
      rethrowDuplicate(error);
    }
  }

  async findAll() {
    const items = await this.items.find().sort({ name: 1, _id: 1 }).exec();
    return items.map(toPublicLeague);
  }

  async findOne(id: string) {
    return toPublicLeague(await this.requireOne(id));
  }

  async update(id: string, dto: UpdateLeagueDto) {
    const current = await this.requireOne(id);
    const sportId = dto.sportId ? (await this.sports.requireOne(dto.sportId))._id : current.sportId;
    if (dto.sportId || dto.slug) {
      const duplicate = await this.items.exists({
        sportId,
        slug: dto.slug ?? current.slug,
        _id: { $ne: current._id },
      });
      if (duplicate) throw new ConflictException('Ya existe una liga con ese deporte y slug');
    }
    try {
      const item = await this.items.findByIdAndUpdate(
        current._id,
        { $set: { ...dto, sportId } },
        { new: true, runValidators: true },
      ).exec();
      if (!item) throw new NotFoundException('League no encontrado');
      return toPublicLeague(item);
    } catch (error: unknown) {
      rethrowDuplicate(error);
    }
  }

  async requireOne(id: string) {
    const item = await this.items.findById(toObjectId(id)).exec();
    if (!item) throw new NotFoundException('League no encontrado');
    return item;
  }
}

