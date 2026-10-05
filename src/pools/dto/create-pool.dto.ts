import { Transform } from 'class-transformer';
import { ArrayMinSize, ArrayUnique, IsArray, IsMongoId, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreatePoolDto {
  @IsMongoId()
  seasonId: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsMongoId({ each: true })
  roundIds: string[];

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}
