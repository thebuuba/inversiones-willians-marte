import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

export type PrintJobKind = 'RECEIPT_THERMAL' | 'DOCUMENT_LETTER';
export type PrintSourceDevice = 'IOS' | 'ANDROID' | 'WEB';

export class CreatePrintJobDto {
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  title: string;

  @IsOptional()
  @IsIn(['RECEIPT_THERMAL', 'DOCUMENT_LETTER'])
  kind?: PrintJobKind;

  @IsString()
  @MinLength(1)
  @MaxLength(524_288)
  html: string;

  @IsOptional()
  @IsIn(['IOS', 'ANDROID', 'WEB'])
  sourceDevice?: PrintSourceDevice;
}

export class PollPrintBridgeDto {
  @IsString()
  @MinLength(4)
  @MaxLength(120)
  bridgeId: string;

  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(180)
  receiptPrinter?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(180)
  documentPrinter?: string | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  maxJobs?: number;
}

export class CompletePrintJobDto {
  @IsOptional()
  @IsString()
  @MaxLength(180)
  printerName?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  bridgeId?: string | null;
}

export class FailPrintJobDto {
  @IsString()
  @MinLength(1)
  @MaxLength(400)
  errorMessage: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  bridgeId?: string | null;
}
