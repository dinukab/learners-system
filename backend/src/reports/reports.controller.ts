import { Controller, Get, Query } from '@nestjs/common';
import { RequirePermission } from '../rbac/require-permission.decorator';
import { ReportsService } from './reports.service';
import { rangeSchema, type Range } from './reports.schemas';

@Controller()
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('dashboard')
  @RequirePermission('dashboard.read')
  dashboard() {
    return this.reports.dashboard();
  }

  @Get('reports/learners')
  @RequirePermission('report.read')
  learners(@Query({ schema: rangeSchema }) range: Range) {
    return this.reports.learnersReport(range);
  }

  @Get('reports/lessons')
  @RequirePermission('report.read')
  lessons(@Query({ schema: rangeSchema }) range: Range) {
    return this.reports.lessonsReport(range);
  }

  @Get('reports/instructors')
  @RequirePermission('report.read')
  instructors(@Query({ schema: rangeSchema }) range: Range) {
    return this.reports.instructorsReport(range);
  }

  @Get('reports/vehicles')
  @RequirePermission('report.read')
  vehicles(@Query({ schema: rangeSchema }) range: Range) {
    return this.reports.vehiclesReport(range);
  }

  @Get('reports/exams')
  @RequirePermission('report.read')
  exams(@Query({ schema: rangeSchema }) range: Range) {
    return this.reports.examsReport(range);
  }

  @Get('reports/learning')
  @RequirePermission('report.read')
  learning() {
    return this.reports.learningReport();
  }

  /** Money needs the finance report permission on top. */
  @Get('reports/finance')
  @RequirePermission('report.finance')
  finance(@Query({ schema: rangeSchema }) range: Range) {
    return this.reports.financeReport(range);
  }
}
