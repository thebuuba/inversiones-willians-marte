import { IsString, Matches } from 'class-validator';

export class RevealClientCardPinDto {
  @IsString()
  @Matches(/^\d{4,8}$/)
  accessPin: string;
}
