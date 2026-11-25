import { IsBoolean } from 'class-validator';

export class UpdatePlayoffSlotPaymentDto {
  @IsBoolean()
  paid: boolean;
}
