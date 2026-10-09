import { IsEnum } from 'class-validator';
import { MatchStatus } from '../schemas/match.schema.js';

export class UpdateMatchStatusDto {
  @IsEnum(MatchStatus)
  status: MatchStatus;
}
