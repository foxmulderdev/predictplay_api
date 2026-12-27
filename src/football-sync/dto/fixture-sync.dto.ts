import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayNotEmpty, ArrayUnique, IsArray, IsDateString, IsInt, Matches, IsMongoId, IsNotEmpty, IsOptional, IsString, Min, ValidateNested } from 'class-validator';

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

export class CalendarImportDto {
  @Matches(/^[a-f0-9]{64}$/)
  version: string;
}

class TeamLinkDto {
  @Matches(/^[a-zA-Z0-9_-]{1,80}$/)
  externalId: string;

  @IsMongoId()
  teamId: string;
}

export class CalendarLinksDto {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(50)
  @ArrayUnique((link: TeamLinkDto) => link?.externalId)
  @ArrayUnique((link: TeamLinkDto) => link?.teamId)
  @ValidateNested({ each: true })
  @Type(() => TeamLinkDto)
  links: TeamLinkDto[];
}
