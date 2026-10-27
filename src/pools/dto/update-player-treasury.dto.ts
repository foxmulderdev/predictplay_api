import { IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class UpdatePlayerTreasuryDto {
  @IsNumber()
  @Min(0)
  paidAmount: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  prepaidRoundsCount?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}
