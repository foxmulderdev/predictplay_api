import { Transform, Type } from 'class-transformer';
import { IsObject, ValidateNested, IsBoolean, IsDateString, IsMongoId, IsString, Matches, MinLength, ValidateIf } from 'class-validator';

export class GoalSeasonDto {
  @Matches(/^[a-zA-Z0-9_-]{1,80}$/)
  leagueId: string;

  @Matches(/^\d{4}\/\d{4}$/)
  leagueYear: string;

  @Matches(/^\d{1,20}$/)
  stageKey: string;

  @Matches(/^(Apertura|Clausura|Current)$/i)
  stageName: string;
}

export class CreateSeasonDto {
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsObject()
  @ValidateNested()
  @Type(() => GoalSeasonDto)
  goalApi?: GoalSeasonDto;

  @IsMongoId()
  leagueId: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(1)
  name: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(1)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  slug: string;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsDateString({ strict: true })
  startDate?: string;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsDateString({ strict: true })
  endDate?: string;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsBoolean()
  active?: boolean;
}

