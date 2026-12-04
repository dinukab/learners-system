import { Body, Controller, Get, Patch } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { z } from 'zod';
import { RequirePermission } from '../rbac/require-permission.decorator';
import { SchoolsService } from './schools.service';

const timezones = new Set(Intl.supportedValuesOf('timeZone'));

export const updateSchoolSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    email: z.email().max(254).nullable(),
    phone: z.string().trim().max(30).nullable(),
    address: z.string().trim().max(300).nullable(),
    timezone: z.string().refine((tz) => timezones.has(tz), 'Unknown time zone'),
    lessonMinutes: z.number().int().min(15).max(240).multipleOf(15, 'Use steps of 15 minutes'),
    openMinute: z.number().int().min(0).max(1439),
    closeMinute: z.number().int().min(1).max(1440),
    openDays: z.array(z.number().int().min(0).max(6)).min(1, 'Choose at least one day').max(7),
    /** Hours before a lesson to remind the learner; 0 = off. */
    lessonReminderHours: z.number().int().min(0).max(168),
    examReminderDays: z.number().int().min(0).max(30),
    expiryAlertDays: z.number().int().min(0).max(120),
    balanceReminders: z.boolean(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update')
  .refine(
    (v) => v.openMinute === undefined || v.closeMinute === undefined || v.closeMinute > v.openMinute,
    { message: 'Closing time must be after opening time', path: ['closeMinute'] },
  );
export type UpdateSchool = z.infer<typeof updateSchoolSchema>;

@Controller('school')
export class SchoolsController {
  constructor(private readonly schools: SchoolsService) {}

  @Get()
  @Can.Anyone()
  get(@CurrentUser('schoolId') schoolId: string) {
    return this.schools.get(schoolId);
  }

  @Patch()
  @RequirePermission('settings.manage')
  update(
    @CurrentUser('schoolId') schoolId: string,
    @Body({ schema: updateSchoolSchema }) body: UpdateSchool,
  ) {
    return this.schools.update(schoolId, body);
  }
}
