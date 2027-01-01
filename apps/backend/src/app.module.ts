import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import {
  CloudflareThrottlerGuard,
  CloudflareThrottlerStorage,
} from './common/guards/cloudflare-throttler.guard';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { ClientsModule } from './modules/clients/clients.module';
import { LoanProductsModule } from './modules/loan-products/loan-products.module';
import { LoansModule } from './modules/loans/loans.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { PayrollModule } from './modules/payroll/payroll.module';
import { ReportsModule } from './modules/reports/reports.module';
import { AuditModule } from './modules/audit/audit.module';
import { RequestsModule } from './modules/requests/requests.module';
import { InvestorsModule } from './modules/investors/investors.module';
import { InvestmentsModule } from './modules/investments/investments.module';
import { InvestorPaymentsModule } from './modules/investor-payments/investor-payments.module';
import { DocumentsModule } from './modules/documents/documents.module';
import { TasksModule } from './modules/tasks/tasks.module';
import { PortfoliosModule } from './modules/portfolios/portfolios.module';
import { CollectionInteractionsModule } from './modules/collection-interactions/collection-interactions.module';
import { CashModule } from './modules/cash/cash.module';
import { SearchModule } from './modules/search/search.module';
import { SettingsModule } from './modules/settings/settings.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { BackupModule } from './modules/backup/backup.module';
import { SetupModule } from './modules/setup/setup.module';
import { SyncModule } from './modules/sync/sync.module';
import { PrintJobsModule } from './modules/print-jobs/print-jobs.module';
import { VisitRoutesModule } from './modules/visit-routes/visit-routes.module';
import { DesktopSyncInterceptor } from './modules/sync/desktop-sync.interceptor';
import { IdempotencyInterceptor } from './modules/sync/idempotency.interceptor';
import { ResponseInterceptor } from './common/interceptors/response.interceptor';
import { HealthController } from './health.controller';
import { KeepaliveService } from './common/services/keepalive.service';

const isCloudflareWorker = process.env.CLOUDFLARE_WORKER === 'true';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      ...(isCloudflareWorker ? { ignoreEnvFile: true } : { envFilePath: '.env' }),
    }),
    ...(isCloudflareWorker ? [] : [ScheduleModule.forRoot()]),
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: 60000, limit: 300 }],
      ...(isCloudflareWorker ? { storage: new CloudflareThrottlerStorage() } : {}),
    }),
    AuthModule,
    UsersModule,
    ClientsModule,
    LoanProductsModule,
    LoansModule,
    PaymentsModule,
    PayrollModule,
    ReportsModule,
    AuditModule,
    RequestsModule,
    InvestorsModule,
    InvestmentsModule,
    InvestorPaymentsModule,
    DocumentsModule,
    TasksModule,
    PortfoliosModule,
    CollectionInteractionsModule,
    CashModule,
    SearchModule,
    SettingsModule,
    NotificationsModule,
    BackupModule,
    SetupModule,
    SyncModule,
    PrintJobsModule,
    VisitRoutesModule,
  ],
  controllers: [HealthController],
  providers: [
    ...(isCloudflareWorker ? [] : [KeepaliveService]),
    { provide: APP_GUARD, useClass: CloudflareThrottlerGuard },
    // Register ResponseInterceptor as the outermost APP_INTERCEPTOR so short-circuited
    // desktop write-through and idempotency replay responses always retain the { success, data } envelope.
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
    { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
    { provide: APP_INTERCEPTOR, useClass: DesktopSyncInterceptor },
  ],
})
export class AppModule {}
