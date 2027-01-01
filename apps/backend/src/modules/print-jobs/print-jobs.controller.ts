import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/strategies/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators';
import type { ScopeUser } from '../../common/portfolio-scope';
import {
  CompletePrintJobDto,
  CreatePrintJobDto,
  FailPrintJobDto,
  PollPrintBridgeDto,
} from './dto/print-jobs.dto';
import { PrintJobsService } from './print-jobs.service';

@Controller('print-jobs')
@UseGuards(JwtAuthGuard)
export class PrintJobsController {
  constructor(private readonly printJobs: PrintJobsService) {}

  @Post()
  createJob(@Body() dto: CreatePrintJobDto, @CurrentUser() user: ScopeUser) {
    return this.printJobs.createJob(dto, user.id);
  }

  @Get('bridge-status')
  getBridgeStatus() {
    return this.printJobs.getBridgeStatus();
  }

  @Post('bridge/poll')
  @SkipThrottle()
  pollBridge(@Body() dto: PollPrintBridgeDto, @CurrentUser() user: ScopeUser) {
    return this.printJobs.pollBridge(dto, user.id);
  }

  @Get(':id')
  getJob(@Param('id') id: string) {
    return this.printJobs.getJob(id);
  }

  @Patch(':id/complete')
  completeJob(@Param('id') id: string, @Body() dto: CompletePrintJobDto) {
    return this.printJobs.completeJob(id, dto);
  }

  @Patch(':id/fail')
  failJob(@Param('id') id: string, @Body() dto: FailPrintJobDto) {
    return this.printJobs.failJob(id, dto);
  }
}
