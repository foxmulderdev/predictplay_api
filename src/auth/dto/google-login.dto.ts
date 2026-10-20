import { IsNotEmpty, IsString } from 'class-validator';
import { SessionModeDto } from './session-mode.dto.js';

export class GoogleLoginDto extends SessionModeDto {
  @IsString()
  @IsNotEmpty()
  credential: string;
}
