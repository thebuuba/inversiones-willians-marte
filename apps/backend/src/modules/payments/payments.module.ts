import { Module } from '@nestjs/common';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { LoanPayoffService } from '../loans/loan-payoff.service';

@Module({
  controllers: [PaymentsController],
  providers: [PaymentsService, LoanPayoffService],
  exports: [PaymentsService],
})
export class PaymentsModule {}
