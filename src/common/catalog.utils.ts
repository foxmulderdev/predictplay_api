import { BadRequestException, ConflictException } from '@nestjs/common';
import { isObjectIdOrHexString, Types } from 'mongoose';

export function toObjectId(value: string): Types.ObjectId {
  if (!isObjectIdOrHexString(value)) {
    throw new BadRequestException('ObjectId inválido');
  }
  return new Types.ObjectId(value);
}

export function rethrowDuplicate(error: unknown): never {
  if (error instanceof Error && 'code' in error && error.code === 11000) {
    throw new ConflictException('El registro ya existe');
  }
  throw error;
}

export function validateDateRange(startDate?: string, endDate?: string): void {
  if (startDate && endDate && new Date(startDate) > new Date(endDate)) {
    throw new BadRequestException('startDate debe ser anterior o igual a endDate');
  }
}

