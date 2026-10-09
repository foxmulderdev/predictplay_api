import { IsEnum } from 'class-validator';
import { MatchOutcome } from '../../common/match-outcome.js';

export class SavePredictionDto {
  @IsEnum(MatchOutcome)
  prediction: MatchOutcome;
}
