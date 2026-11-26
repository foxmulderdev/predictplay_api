import { IsMongoId } from 'class-validator';

export class ResolvePlayoffFinalDto {
  @IsMongoId()
  winnerTeamId: string;
}
