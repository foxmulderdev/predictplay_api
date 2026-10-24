import { Transform } from 'class-transformer';
import { IsBoolean, IsMongoId, IsOptional, IsString, IsUrl, Matches, MinLength } from 'class-validator';

export class UpdateTeamDto {
  @IsOptional()
  @IsMongoId()
  leagueId?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @MinLength(1)
  name?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @MinLength(1)
  shortName?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() || undefined : value ?? undefined)
  @IsString()
  @MinLength(1)
  goalApiName?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @MinLength(1)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  slug?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @MinLength(1)
  @Matches(/^[A-Z]{2}$/)
  countryCode?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() || undefined : value ?? undefined)
  @IsString()
  @MinLength(1)
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  logoUrl?: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}
