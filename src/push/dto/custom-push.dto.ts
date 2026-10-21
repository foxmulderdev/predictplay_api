import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, Equals, IsArray, IsIn, IsInt, IsMongoId, IsOptional, IsString, IsUUID, Length, Matches, Max, Min, ValidateIf } from 'class-validator';

export class CustomPushRecipientsDto {
  @IsOptional() @IsString() @Length(0, 100) search?: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(100000) page: number = 1;
  @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize: number = 20;
}

export class CustomPushScopeDto {
  @IsIn(['group', 'pool', 'global', 'self'])
  scope: 'group' | 'pool' | 'global' | 'self';

  // Global uses "all", self uses "self"; membership scopes use an ObjectId.
  @IsString() @Matches(/^(?:[a-f\d]{24}|self|all)$/i)
  scopeId: string;
}

export class SendCustomPushDto extends CustomPushScopeDto {
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(5000) @IsMongoId({ each: true })
  userIds?: string[];

  @IsUUID('4') idempotencyKey: string;
  @Equals(true) confirm: boolean;

  @IsString() @Length(1, 80) @Matches(/^[^<>\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]+$/u)
  title: string;

  @IsString() @Length(1, 500) @Matches(/^[^<>\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]+$/u)
  body: string;

  @IsOptional() @IsString() @Length(1, 200)
  @Matches(/^\/#\/(?:home|profile|groups(?:\/[a-f\d]{24})?|pools(?:\/[a-f\d]{24}(?:\/rounds\/[a-f\d]{24})?)?)$/i)
  destination?: string;
}
