import { Module } from '@nestjs/common';
import { VisitRoutesController } from './visit-routes.controller';
import { VisitRoutesService } from './visit-routes.service';

@Module({
  controllers: [VisitRoutesController],
  providers: [VisitRoutesService],
  exports: [VisitRoutesService],
})
export class VisitRoutesModule {}
