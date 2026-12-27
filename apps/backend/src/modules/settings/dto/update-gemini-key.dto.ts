import { IsString, MaxLength } from 'class-validator';

export class UpdateGeminiKeyDto {
  @IsString()
  @MaxLength(256)
  apiKey!: string;
}
