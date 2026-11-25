import { IsNumber, Min } from 'class-validator';

export class UpdatePoolPlayoffFeeDto {
  @IsNumber()
  @Min(0)
  entryFee: number;
}
