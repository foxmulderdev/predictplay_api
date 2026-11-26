import { ArrayUnique, IsArray, IsMongoId } from 'class-validator';

export class UpdatePoolPlayoffRoundsDto {
  @IsArray()
  @ArrayUnique()
  @IsMongoId({ each: true })
  roundIds: string[];
}
