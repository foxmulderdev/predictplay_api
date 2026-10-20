import { IsIn, IsOptional } from 'class-validator';

export class SessionModeDto {
  @IsOptional()
  @IsIn(['standard', 'persistent'])
  sessionMode?: 'standard' | 'persistent';
}
