import { IsDefined, IsInt, Min } from 'class-validator';

export class UpdateMatchResultDto {
  @IsDefined()
  @IsInt()
  @Min(0)
  homeScore: number;

  @IsDefined()
  @IsInt()
  @Min(0)
  awayScore: number;
}
