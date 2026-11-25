import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsMongoId,
  IsNumber,
  IsOptional,
  Min,
  ValidateNested,
} from 'class-validator';

export class PlayoffSeedTeamDto {
  @IsMongoId()
  teamId: string;

  @IsInt()
  @Min(1)
  seed: number;
}

export class CreatePoolPlayoffDto {
  @IsNumber()
  @Min(0)
  entryFee: number;

  @IsArray()
  @ArrayMinSize(2)
  @ValidateNested({ each: true })
  @Type(() => PlayoffSeedTeamDto)
  teams: PlayoffSeedTeamDto[];

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsMongoId({ each: true })
  roundIds?: string[];
}
