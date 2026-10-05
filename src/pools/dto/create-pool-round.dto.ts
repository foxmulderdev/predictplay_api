import { Transform } from 'class-transformer';
import { IsDateString, IsInt, IsString, Min, MinLength, ValidateIf } from 'class-validator';

export class CreatePoolRoundDto {
  @IsInt()
  @Min(1)
  number: number;

  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @MinLength(1)
  name: string;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsDateString({ strict: true })
  startDate?: string;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsDateString({ strict: true })
  endDate?: string;
}
