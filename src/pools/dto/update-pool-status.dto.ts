import { IsEnum } from 'class-validator';
import { PoolStatus } from '../schemas/pool.schema.js';

export class UpdatePoolStatusDto {
  @IsEnum(PoolStatus)
  status: PoolStatus;
}
