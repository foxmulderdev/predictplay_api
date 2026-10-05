import { IsDateString, IsMongoId, IsOptional } from 'class-validator';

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
}
