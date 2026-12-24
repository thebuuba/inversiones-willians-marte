import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import type { PaymentFrequency } from '@inversiones/shared';

export class ImportLoanRowDto {
  @IsOptional()
  @IsString()
  legacyLoanNumber?: string | null;

  @IsString()
  clientFullName: string;

  @IsOptional()
  @IsString()
  clientIdentification?: string | null;

  @IsOptional()
  @IsString()
  clientPhone?: string | null;

  @IsOptional()
  @IsString()
  clientAltPhone?: string | null;

  @IsOptional()
  @IsString()
  clientEmail?: string | null;

  @IsOptional()
  @IsString()
  clientAddress?: string | null;

  @IsIn(['INDEFINITE', 'FIXED'])
  interestType: 'INDEFINITE' | 'FIXED';

  @IsIn(['DAILY', 'WEEKLY', 'BIWEEKLY', 'MONTHLY', 'QUARTERLY'])
  paymentFrequency: PaymentFrequency;

  @IsNumber()
  @Min(0)
  principal: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  remainingPrincipal?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  remainingInterest?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  remainingBalance?: number | null;

  @IsNumber()
  @Min(0)
  monthlyInterestRate: number;

  @IsNumber()
  @Min(0)
  installmentAmount: number;

  @IsNumber()
  @Min(1)
  term: number;

  @IsNumber()
  @Min(0)
  paidInstallments: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  pendingInstallments?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  overdueDays?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  pendingLateFee?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  amountDueNow?: number | null;

  @IsString()
  startDate: string;

  @IsOptional()
  @IsString()
  nextPaymentDate?: string | null;

  @IsOptional()
  @IsString()
  endDate?: string | null;

  @IsOptional()
  @IsString()
  createdAt?: string | null;

  @IsOptional()
  @IsString()
  lastPaymentDate?: string | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  lastPaymentAmount?: number | null;

  @IsOptional()
  @IsString()
  portfolioName?: string | null;

  @IsOptional()
  @IsString()
  guarantorName?: string | null;

  @IsOptional()
  @IsString()
  loanCategory?: string | null;

  @IsOptional()
  @IsString()
  notes?: string | null;
}

export class ImportLoansDto {
  @IsArray()
  @ArrayMaxSize(1000)
  @ValidateNested({ each: true })
  @Type(() => ImportLoanRowDto)
  loans: ImportLoanRowDto[];

  @IsOptional()
  @IsBoolean()
  autoCreateClients?: boolean;

  @IsOptional()
  @IsBoolean()
  autoCreatePortfolios?: boolean;

  @IsOptional()
  @IsBoolean()
  skipDuplicates?: boolean;
}
