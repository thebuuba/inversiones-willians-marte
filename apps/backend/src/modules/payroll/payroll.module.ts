import { Module } from '@nestjs/common';
import { PaymentsModule } from '../payments/payments.module';
import { PayrollController } from './payroll.controller';
import { PayrollService } from './payroll.service';

@Module({
  imports: [PaymentsModule],
  controllers: [PayrollController],
  providers: [PayrollService],
})
export class PayrollModule {}
