import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export type VisitRouteStatus = 'PENDING' | 'COLLECTED' | 'PROMISED' | 'NOT_HOME' | 'SKIPPED';

export const VISIT_ROUTE_STATUSES: readonly VisitRouteStatus[] = [
  'PENDING',
  'COLLECTED',
  'PROMISED',
  'NOT_HOME',
  'SKIPPED',
];

export class GenerateVisitRouteDto {
  @IsString()
  collectorId: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  routeDate?: string;

  @IsOptional()
  @IsString()
  portfolioId?: string | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  maxStops?: number;

  @IsOptional()
  @IsBoolean()
  replacePending?: boolean;
}

export class CreateVisitRouteItemDto {
  @IsString()
  collectorId: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  routeDate?: string;

  @IsInt()
  @Min(1)
  clientId: number;

  @IsOptional()
  @IsString()
  loanId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string | null;
}

export class UpdateVisitRouteItemDto {
  @IsOptional()
  @IsIn(VISIT_ROUTE_STATUSES)
  status?: VisitRouteStatus;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  outcomeNote?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10_000)
  sortOrder?: number;
}
