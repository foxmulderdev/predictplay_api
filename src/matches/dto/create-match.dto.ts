import { IsDateString, IsMongoId } from 'class-validator';

export class CreateMatchDto {
  @IsMongoId()
  homeTeamId: string;

  @IsMongoId()
  awayTeamId: string;

  @IsDateString({ strict: true })
  kickoffAt: string;
}

