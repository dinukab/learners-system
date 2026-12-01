import { Injectable, Logger } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma/client';
import { getRequestContext } from '../common/request-context';
import { paginate, skipTake } from '../common/pagination';
import type { AuditQuery } from './audit.schemas';

export interface AuditEntry {
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  /** Defaults to the signed-in user. */
  actorId?: string | null;
  /** Defaults to the signed-in user's school. */
  schoolId?: string | null;
}

type Tx = Prisma.TransactionClient;

/**
 * Records sensitive actions (SEC-10): who did what to which record, when,
 * from where, and what changed. Pass `tx` to write inside the same
 * transaction as the change itself.
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthenticationContext,
  ) {}

  async record(entry: AuditEntry, tx?: Tx): Promise<void> {
    const user = this.auth.user;
    const ctx = getRequestContext();
    const data: Prisma.AuditLogUncheckedCreateInput = {
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      actorId: entry.actorId !== undefined ? entry.actorId : (user?.id ?? null),
      schoolId:
        entry.schoolId !== undefined ? entry.schoolId : (user?.schoolId ?? null),
      before: toJson(entry.before),
      after: toJson(entry.after),
      ip: ctx?.ip ?? null,
      userAgent: ctx?.userAgent ?? null,
    };
    if (tx) {
      await tx.auditLog.create({ data });
      return;
    }
    try {
      await this.prisma.auditLog.create({ data });
    } catch (error) {
      // Outside a transaction the action already happened: log, don't fail it.
      this.logger.error(`Failed to write audit log for ${entry.action}`, error);
    }
  }

  async list(schoolId: string, query: AuditQuery) {
    const where: Prisma.AuditLogWhereInput = {
      schoolId,
      ...(query.actorId ? { actorId: query.actorId } : {}),
      ...(query.entityType ? { entityType: query.entityType } : {}),
      ...(query.entityId ? { entityId: query.entityId } : {}),
      ...(query.action ? { action: { startsWith: query.action } } : {}),
      ...(query.from || query.to
        ? {
            createdAt: {
              ...(query.from ? { gte: query.from } : {}),
              ...(query.to ? { lte: query.to } : {}),
            },
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        ...skipTake(query),
        include: {
          actor: { select: { id: true, firstName: true, lastName: true, email: true } },
        },
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return paginate(items, total, query);
  }
}

function toJson(value: unknown) {
  if (value === undefined || value === null) return Prisma.DbNull;
  return value as Prisma.InputJsonValue;
}
