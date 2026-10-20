import { Type } from 'class-transformer';
import { IsBoolean, IsDefined, IsIn, IsOptional, IsString, IsUrl, Matches, MaxLength, ValidateNested } from 'class-validator';

export class UpdatePushPreferenceDto {
  @IsBoolean()
  pushNotificationsEnabled: boolean;
}

class PushKeysDto {
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{87}=?$/)
  p256dh: string;

  @IsString()
  @Matches(/^[A-Za-z0-9_-]{22}(==)?$/)
  auth: string;
}

export class DeletePushSubscriptionDto {
  @IsUrl({ protocols: ['https'], require_protocol: true, disallow_auth: true })
  @MaxLength(4096)
  endpoint: string;
}

export class RegisterPushSubscriptionDto extends DeletePushSubscriptionDto {
  @IsOptional()
  @IsIn(['android', 'desktop', 'ios'])
  platform?: 'android' | 'desktop' | 'ios';

  @IsDefined()
  @ValidateNested()
  @Type(() => PushKeysDto)
  keys: PushKeysDto;
}
