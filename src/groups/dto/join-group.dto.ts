import { Transform } from 'class-transformer';
import { IsString, Matches } from 'class-validator';

export class JoinGroupDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{12}$/)
  inviteCode: string;
}
