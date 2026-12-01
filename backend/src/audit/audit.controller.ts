import { Controller, Get, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { RequirePermission } from '../rbac/require-permission.decorator';
import { AuditService } from './audit.service';
import { auditQuerySchema, type AuditQuery } from './audit.schemas';

@Controller('audit-logs')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  @RequirePermission('audit.read')
  list(
    @CurrentUser('schoolId') schoolId: string,
    @Query({ schema: auditQuerySchema }) query: AuditQuery,
  ) {
    return this.audit.list(schoolId, query);
  }
}
