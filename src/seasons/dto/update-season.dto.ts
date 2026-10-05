import { Transform } from 'class-transformer';
import { IsBoolean, IsDateString, IsMongoId, IsOptional, IsString, Matches, MinLength } from 'class-validator';

export class UpdateSeasonDto {
  @IsOptional()
  @IsMongoId()
  leagueId?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @MinLength(1)
  name?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @MinLength(1)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  slug?: string;

  @IsOptional()
  @IsDateString({ strict: true })
  startDate?: string;

  @IsOptional()
  @IsDateString({ strict: true })
  endDate?: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}
