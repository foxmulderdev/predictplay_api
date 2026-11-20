import { Type } from 'class-transformer';
import { ArrayNotEmpty, IsArray, IsDateString, IsInt, IsMongoId, IsNotEmpty, IsOptional, IsString, Min, ValidateNested } from 'class-validator';

export class ImportFixtureItemDto {
  @IsString()
  @IsNotEmpty()
  goalApiFixtureId: string;

  @IsMongoId()
  homeTeamId: string;

  @IsMongoId()
  awayTeamId: string;

  @IsDateString({ strict: true })
  kickoffAt: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  homeScore?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  awayScore?: number;

  @IsOptional()
  @IsString()
  providerStatus?: string;
}

export class ImportRoundFixturesDto {
  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => ImportFixtureItemDto)
  fixtures: ImportFixtureItemDto[];
}
