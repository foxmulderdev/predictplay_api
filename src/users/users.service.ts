import { ConflictException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { User } from './schemas/user.schema';

@Injectable()
export class UsersService {
  constructor(@InjectModel(User.name) private readonly users: Model<User>) {}

  findByEmail(email: string) {
    return this.users
      .findOne({ email: email.trim().toLowerCase() })
      .select('+passwordHash')
      .exec();
  }

  findById(id: string) {
    return this.users.findById(id).exec();
  }

  async create(name: string, email: string, passwordHash: string) {
    try {
      return await this.users.create({
        name,
        email: email.trim().toLowerCase(),
        passwordHash,
      });
    } catch (error: unknown) {
      if (error instanceof Error && 'code' in error && error.code === 11000) {
        throw new ConflictException('El email ya está registrado');
      }
      throw error;
    }
  }
}
