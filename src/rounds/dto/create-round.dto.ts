import { Transform } from 'class-transformer';
import { IsDateString, IsEnum, IsInt, IsString, Min, MinLength, ValidateIf } from 'class-validator';
import { RoundStatus } from '../schemas/round.schema.js';

export class CreateRoundDto {
  @IsInt()
  @Min(1)
  number: number;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(1)
  name: string;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsDateString({ strict: true })
  startDate?: string;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsDateString({ strict: true })
  endDate?: string;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsEnum(RoundStatus)
  status?: RoundStatus;
}

