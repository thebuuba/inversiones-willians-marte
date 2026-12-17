import { IsString, IsUrl, MaxLength, MinLength } from 'class-validator';

export class LinkCloudDto {
  @IsUrl({ require_tld: false, require_protocol: true })
  @MaxLength(300)
  cloudApiUrl: string;

  @IsString()
  @MinLength(2)
  @MaxLength(100)
  username: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  password: string;
}
