import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { toObjectId, rethrowDuplicate } from '../common/catalog.utils.js';

import { CreateSportDto } from './dto/create-sport.dto.js';
import { Sport, toPublicSport } from './schemas/sport.schema.js';

@Injectable()
export class SportsService {
  constructor(
    @InjectModel(Sport.name) private readonly items: Model<Sport>,

  ) {}

  async create(dto: CreateSportDto) {
    try {
      const item = await this.items.create(dto);
      return toPublicSport(item);
    } catch (error: unknown) {
      rethrowDuplicate(error);
    }
  }

  async findAll() {
    const items = await this.items.find().sort({ name: 1, _id: 1 }).exec();
    return items.map(toPublicSport);
  }

  async requireOne(id: string) {
    const item = await this.items.findById(toObjectId(id)).exec();
    if (!item) throw new NotFoundException('Sport no encontrado');
    return item;
  }
}

