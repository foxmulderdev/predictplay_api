import { IsDateString, IsEnum, IsIn, IsInt, IsMongoId, IsOptional, Min } from 'class-validator';
import { MatchStatus } from '../../matches/schemas/match.schema.js';

export class UpsertPlayoffLegDto {
  @IsInt()
  @Min(0)
  roundIndex: number;

  @IsIn([1, 2])
  legNumber: 1 | 2;

  @IsMongoId()
  homeTeamId: string;

  @IsMongoId()
  awayTeamId: string;

  @IsOptional()
  @IsDateString()
  kickoffAt?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  homeScore?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  awayScore?: number;

  @IsEnum(MatchStatus)
  status: MatchStatus;
}
