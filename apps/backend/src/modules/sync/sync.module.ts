import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { StorageModule } from '../../common/storage/storage.module';
import { getAuthJwtOptions } from '../auth/auth.module';
import { BackupModule } from '../backup/backup.module';
import { DesktopSyncService } from './desktop-sync.service';
import { SyncController } from './sync.controller';

@Module({
  imports: [
    ConfigModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: getAuthJwtOptions,
    }),
    BackupModule,
    StorageModule,
  ],
  controllers: [SyncController],
  providers: [DesktopSyncService],
  exports: [DesktopSyncService, StorageModule],
})
export class SyncModule {}
