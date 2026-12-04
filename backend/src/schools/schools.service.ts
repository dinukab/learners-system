import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { UpdateSchool } from './schools.controller';

const schoolSelect = {
  id: true,
  name: true,
  code: true,
  email: true,
  phone: true,
  address: true,
  timezone: true,
  currency: true,
  lessonMinutes: true,
  openMinute: true,
  closeMinute: true,
  openDays: true,
  lessonReminderHours: true,
  examReminderDays: true,
  expiryAlertDays: true,
  balanceReminders: true,
} as const;

@Injectable()
export class SchoolsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  get(schoolId: string) {
    return this.prisma.school.findUniqueOrThrow({
      where: { id: schoolId },
      select: schoolSelect,
    });
  }

  async update(schoolId: string, input: UpdateSchool) {
    const before = await this.get(schoolId);
    const open = input.openMinute ?? before.openMinute;
    const close = input.closeMinute ?? before.closeMinute;
    if (close <= open) throw new BadRequestException('Closing time must be after opening time');
    if (input.openDays) input.openDays = [...new Set(input.openDays)].sort((a, b) => a - b);
    return this.prisma.$transaction(async (tx) => {
      const saved = await tx.school.update({
        where: { id: schoolId },
        data: input,
        select: schoolSelect,
      });
      await this.audit.record(
        {
          action: 'school.updated',
          entityType: 'school',
          entityId: schoolId,
          before: Object.fromEntries(
            Object.keys(input).map((k) => [k, before[k as keyof typeof before]]),
          ),
          after: input,
        },
        tx,
      );
      return saved;
    });
  }
}
