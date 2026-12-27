import { Module } from '@nestjs/common';
import { PaymentsModule } from '../payments/payments.module';
import { PayrollController } from './payroll.controller';
import { SettingsModule } from '../settings/settings.module';
import { PayrollVoucherScannerService } from './payroll-voucher-scanner.service';
import { PayrollVoucherCaptureController } from './payroll-voucher-capture.controller';
import { PayrollService } from './payroll.service';

@Module({
  imports: [PaymentsModule, SettingsModule],
  controllers: [PayrollController, PayrollVoucherCaptureController],
  providers: [PayrollService, PayrollVoucherScannerService],
})
export class PayrollModule {}
