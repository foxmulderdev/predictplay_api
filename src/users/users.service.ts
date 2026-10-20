import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { User } from './schemas/user.schema.js';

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

  async setPasswordReset(email: string, tokenHash: string, expiresAt: Date) {
    return this.users.findOneAndUpdate(
      { email, passwordHash: { $type: 'string', $ne: '' } },
      { $set: { passwordResetTokenHash: tokenHash, passwordResetExpiresAt: expiresAt } },
      { new: true },
    ).select('email').exec();
  }

  async clearPasswordReset(tokenHash: string) {
    await this.users.updateOne({ passwordResetTokenHash: tokenHash }, {
      $unset: { passwordResetTokenHash: 1, passwordResetExpiresAt: 1 },
    }).exec();
  }

  async resetPassword(tokenHash: string, passwordHash: string) {
    const result = await this.users.updateOne({
      passwordResetTokenHash: tokenHash,
      passwordResetExpiresAt: { $gt: new Date() },
      passwordHash: { $type: 'string', $ne: '' },
    }, {
      $set: { passwordHash },
      $inc: { sessionVersion: 1 },
      $unset: { passwordResetTokenHash: 1, passwordResetExpiresAt: 1 },
    }).exec();
    return result.modifiedCount === 1;
  }

  async findOrCreateGoogleUser(name: string, email: string, googleId: string) {
    const normalizedEmail = email.trim().toLowerCase();
    for (let attempt = 0; ; attempt++) {
      try {
        const existing = await this.users.findOne({ email: normalizedEmail }).exec();
        if (existing) {
          if (existing.googleId && existing.googleId !== googleId) {
            throw new UnauthorizedException('La cuenta está vinculada a otra identidad Google');
          }
          const user = await this.users.findOneAndUpdate(
            { _id: existing._id, $or: [{ googleId: { $exists: false } }, { googleId }] },
            { $set: { googleId } },
            { new: true },
          ).exec();
          if (!user) throw new UnauthorizedException('No se pudo vincular la identidad Google');
          return user;
        }
        return await this.users.create({ name, email: normalizedEmail, googleId });
      } catch (error: unknown) {
        if (error instanceof Error && 'code' in error && error.code === 11000) {
          // Resolve a concurrent creation/link once; unique indexes protect both identities.
          if (attempt === 0) continue;
          throw new ConflictException('El email o la identidad Google ya están vinculados');
        }
        throw error;
      }
    }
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
