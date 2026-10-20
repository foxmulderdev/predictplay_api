import { Transform } from 'class-transformer';
import { IsString, Length, Matches } from 'class-validator';

export class PutPaymentAccountDto {
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @Length(1, 150)
  holder: string;

  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @Length(1, 100)
  bank: string;

  @IsString()
  @Matches(/^[0-9]{18}$/, { message: 'La CLABE debe contener exactamente 18 dígitos' })
  clabe: string;
}
