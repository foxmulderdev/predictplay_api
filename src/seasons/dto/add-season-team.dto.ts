import { IsMongoId } from 'class-validator';

export class AddSeasonTeamDto {
  @IsMongoId()
  teamId: string;
}

