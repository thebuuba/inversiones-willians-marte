import { IsIn } from 'class-validator';
import type { PayrollRunStatus } from '@inversiones/shared';

export class UpdatePayrollStatusDto {
  @IsIn(['OPEN', 'CLOSED']) status: PayrollRunStatus;
}
