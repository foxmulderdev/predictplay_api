import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { toObjectId, rethrowDuplicate, validateDateRange } from '../common/catalog.utils.js';
import { SeasonsService } from '../seasons/seasons.service.js';
import { CreateRoundDto } from './dto/create-round.dto.js';
import { Round, toPublicRound } from './schemas/round.schema.js';
import { UpdateRoundDto } from './dto/update-round.dto.js';

@Injectable()
export class RoundsService {
  constructor(
    @InjectModel(Round.name) private readonly items: Model<Round>,
    private readonly seasons: SeasonsService,
  ) {}

  async create(seasonId: string, dto: CreateRoundDto) {
    validateDateRange(dto.startDate, dto.endDate);
    const season = await this.seasons.requireOne(seasonId);
    try {
      const item = await this.items.create({ ...dto, seasonId: season._id });
      return toPublicRound(item);
    } catch (error: unknown) {
      rethrowDuplicate(error);
    }
  }

  async findAll(seasonId: string) {
    const parent = await this.seasons.requireOne(seasonId);
    const items = await this.items.find({ seasonId: parent._id }).sort({ number: 1, _id: 1 }).exec();
    return items.map(toPublicRound);
  }

  async findOne(id: string) {
    return toPublicRound(await this.requireOne(id));
  }

  async update(id: string, dto: UpdateRoundDto) {
    const current = await this.requireOne(id);
    if (dto.number !== undefined) {
      const duplicate = await this.items.exists({
        seasonId: current.seasonId,
        number: dto.number,
        _id: { $ne: current._id },
      });
      if (duplicate) throw new ConflictException('Ya existe una jornada con ese número');
    }
    const startDate = dto.startDate !== undefined ? new Date(dto.startDate) : current.startDate;
    const endDate = dto.endDate !== undefined ? new Date(dto.endDate) : current.endDate;
    if (startDate && endDate && endDate < startDate) {
      throw new ConflictException('endDate debe ser posterior o igual a startDate');
    }
    const updated = await this.items.findByIdAndUpdate(
      current._id,
      { $set: dto },
      { new: true, runValidators: true },
    ).exec();
    if (!updated) throw new NotFoundException('Round no encontrado');
    return toPublicRound(updated);
  }

  async requireOne(id: string) {
    const item = await this.items.findById(toObjectId(id)).exec();
    if (!item) throw new NotFoundException('Round no encontrado');
    return item;
  }
}

