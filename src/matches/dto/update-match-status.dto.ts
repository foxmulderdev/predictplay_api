import { IsEnum } from 'class-validator';
import { MatchStatus } from '../schemas/match.schema';

export class UpdateMatchStatusDto {
  @IsEnum(MatchStatus)
  status: MatchStatus;
}
