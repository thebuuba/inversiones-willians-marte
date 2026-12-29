import { ArrayMaxSize, IsArray, IsString } from 'class-validator';

export class MarkNotificationsReadDto {
  @IsArray()
  @ArrayMaxSize(1000)
  @IsString({ each: true })
  keys!: string[];
}
