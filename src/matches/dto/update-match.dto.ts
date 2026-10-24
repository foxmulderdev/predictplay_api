import { IsDateString, IsMongoId, IsOptional, IsString, Length } from 'class-validator';

export class UpdateMatchDto {
  @IsOptional()
  @IsMongoId()
  homeTeamId?: string;

  @IsOptional()
  @IsMongoId()
  awayTeamId?: string;

  @IsOptional()
  @IsDateString({ strict: true })
  kickoffAt?: string;

  @IsOptional()
  @IsString()
  @Length(1, 128)
  goalApiFixtureId?: string;
}
