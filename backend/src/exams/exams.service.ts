import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { Prisma } from '../generated/prisma/client';
import { todayIn } from '../finance/money';
import { NotificationsService } from '../notifications/notifications.service';
import { formatDay } from '../notifications/format';
import { countedLessons, courseInclude, STUDY_STATUSES, visibleCoursesWhere } from '../learning/courses.service';
import type { CreateExam, ExamResultInput, ListExams, UpdateExam } from './exams.schemas';

const EXAM_NAMES = { WRITTEN: 'written exam', PRACTICAL: 'trial (driving test)', MOCK: 'mock test' } as const;

const examInclude = {
  vehicleClass: { select: { code: true, name: true } },
} satisfies Prisma.ExamInclude;

type ExamRow = Prisma.ExamGetPayload<{ include: typeof examInclude }>;

const dateOnly = (d: Date) => d.toISOString().slice(0, 10);
const toMinute = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};
const toTime = (minute: number | null) =>
  minute == null ? null : `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;

export function toExamDto(e: ExamRow, { internal = true } = {}) {
  return {
    id: e.id,
    type: e.type,
    vehicleClass: e.vehicleClass,
    examDate: dateOnly(e.examDate),
    startTime: toTime(e.startMinute),
    venue: e.venue,
    attemptNo: e.attemptNo,
    result: e.result,
    score: e.score,
    scoreOutOf: e.scoreOutOf,
    notes: internal ? e.notes : null,
    resultRecordedAt: e.resultRecordedAt,
    createdAt: e.createdAt,
  };
}

export interface ReadinessItem {
  key: 'written' | 'lessons' | 'courses' | 'mock' | 'practical';
  label: string;
  done: boolean;
  detail: string;
}

@Injectable()
export class ExamsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly auth: AuthenticationContext,
    private readonly notifications: NotificationsService,
  ) {}

  async forLearner(learnerId: string, { internal = true } = {}) {
    const learner = await this.findLearner(learnerId);
    const exams = await this.prisma.exam.findMany({
      where: { learnerId },
      include: examInclude,
      orderBy: [{ examDate: 'desc' }, { createdAt: 'desc' }],
    });
    return {
      exams: exams.map((e) => toExamDto(e, { internal })),
      readiness: await this.readiness(learner, exams),
    };
  }

  async mine() {
    const actor = this.auth.requireUser();
    const learner = await this.prisma.learner.findFirst({
      where: { userId: actor.id, schoolId: actor.schoolId, deletedAt: null },
      select: { id: true },
    });
    if (!learner) throw new NotFoundException('No learner record is linked to your account');
    return this.forLearner(learner.id, { internal: false });
  }

  async list(query: ListExams) {
    const actor = this.auth.requireUser();
    const rows = await this.prisma.exam.findMany({
      where: {
        schoolId: actor.schoolId,
        examDate: { gte: new Date(query.from), lte: new Date(query.to) },
        ...(query.type ? { type: query.type } : {}),
        ...(query.result ? { result: query.result } : {}),
      },
      include: { ...examInclude, learner: { select: { id: true, registrationNo: true, nameWithInitials: true } } },
      orderBy: [{ examDate: 'asc' }, { startMinute: 'asc' }, { createdAt: 'asc' }],
      take: 1000,
    });
    return rows.map((e) => ({ ...toExamDto(e), learner: e.learner }));
  }

  async schedule(learnerId: string, input: CreateExam) {
    const actor = this.auth.requireUser();
    const learner = await this.findLearner(learnerId);
    if (learner.status === 'WITHDRAWN') throw new BadRequestException('This learner has withdrawn');

    const vehicleClass = input.vehicleClass ? await this.resolveClass(input.vehicleClass) : null;
    if (vehicleClass && input.type !== 'MOCK' && !learner.vehicleClasses.some((v) => v.vehicleClassId === vehicleClass.id)) {
      throw new BadRequestException(`The learner isn’t registered for class ${vehicleClass.code}`);
    }
    const vehicleClassId = vehicleClass?.id ?? null;
    const sameKind = { learnerId, type: input.type, vehicleClassId };

    if (input.type !== 'MOCK') {
      const passed = await this.prisma.exam.findFirst({ where: { ...sameKind, result: 'PASSED' }, select: { examDate: true } });
      if (passed) {
        throw new ConflictException(`The learner already passed this exam on ${dateOnly(passed.examDate)}`);
      }
      const open = await this.prisma.exam.findFirst({ where: { ...sameKind, result: 'SCHEDULED' }, select: { examDate: true } });
      if (open) {
        throw new ConflictException(
          `This exam is already scheduled for ${dateOnly(open.examDate)}. Record its result or change its date instead.`,
        );
      }
    }

    const exam = await this.prisma.$transaction(async (tx) => {
      const last = await tx.exam.aggregate({ where: sameKind, _max: { attemptNo: true } });
      const created = await tx.exam.create({
        data: {
          schoolId: actor.schoolId,
          learnerId,
          type: input.type,
          vehicleClassId,
          examDate: new Date(input.examDate),
          startMinute: input.startTime ? toMinute(input.startTime) : null,
          venue: input.venue,
          notes: input.notes,
          attemptNo: (last._max.attemptNo ?? 0) + 1,
          createdById: actor.id,
        },
        include: examInclude,
      });
      await this.audit.record(
        {
          action: 'exam.scheduled',
          entityType: 'learner',
          entityId: learnerId,
          after: { examId: created.id, ...input, attemptNo: created.attemptNo },
        },
        tx,
      );
      return created;
    });
    await this.notifyLearner(learnerId, {
      type: 'exam.scheduled',
      title: 'Exam date set',
      body: `Your ${EXAM_NAMES[exam.type]}${exam.vehicleClass ? ` (class ${exam.vehicleClass.code})` : ''} is on ${formatDay(input.examDate)}${
        input.startTime ? ` at ${input.startTime}` : ''
      }${input.venue ? ` at ${input.venue}` : ''}.`,
      email: true,
    });
    return toExamDto(exam);
  }

  async update(examId: string, input: UpdateExam) {
    const exam = await this.findExam(examId);
    if (exam.result !== 'SCHEDULED') throw new ConflictException('The result is already recorded; only the result can change now');
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.exam.update({
        where: { id: examId },
        data: {
          ...(input.examDate ? { examDate: new Date(input.examDate) } : {}),
          ...(input.startTime !== undefined ? { startMinute: input.startTime ? toMinute(input.startTime) : null } : {}),
          ...(input.venue !== undefined ? { venue: input.venue } : {}),
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
        },
        include: examInclude,
      });
      await this.audit.record(
        {
          action: 'exam.updated',
          entityType: 'learner',
          entityId: exam.learnerId,
          before: { examId, examDate: dateOnly(exam.examDate), startTime: toTime(exam.startMinute), venue: exam.venue },
          after: { examId, ...input },
        },
        tx,
      );
      return row;
    });
    return toExamDto(updated);
  }

  async recordResult(examId: string, input: ExamResultInput) {
    const actor = this.auth.requireUser();
    const exam = await this.findExam(examId);
    const school = await this.prisma.school.findUniqueOrThrow({ where: { id: actor.schoolId }, select: { timezone: true } });
    if (dateOnly(exam.examDate) > todayIn(school.timezone)) {
      throw new BadRequestException('This exam hasn’t happened yet');
    }
    if (input.result === 'PASSED' && exam.type !== 'MOCK') {
      const other = await this.prisma.exam.findFirst({
        where: { learnerId: exam.learnerId, type: exam.type, vehicleClassId: exam.vehicleClassId, result: 'PASSED', id: { not: examId } },
        select: { id: true },
      });
      if (other) throw new ConflictException('Another attempt of this exam is already marked as passed');
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.exam.update({
        where: { id: examId },
        data: {
          result: input.result,
          score: input.result === 'ABSENT' ? null : (input.score ?? null),
          scoreOutOf: input.result === 'ABSENT' ? null : (input.scoreOutOf ?? null),
          ...(input.notes !== undefined && input.notes !== null ? { notes: input.notes } : {}),
          resultRecordedAt: new Date(),
          resultRecordedById: actor.id,
        },
        include: examInclude,
      });
      await this.audit.record(
        {
          action: 'exam.result_recorded',
          entityType: 'learner',
          entityId: exam.learnerId,
          before: { examId, type: exam.type, attemptNo: exam.attemptNo, result: exam.result, score: exam.score },
          after: { examId, type: exam.type, attemptNo: exam.attemptNo, ...input },
        },
        tx,
      );
      return row;
    });

    // After the last trial is passed, staff may want to mark the learner completed.
    let suggestComplete = false;
    if (input.result === 'PASSED' && exam.type === 'PRACTICAL') {
      const learner = await this.findLearner(exam.learnerId);
      const passed = await this.prisma.exam.findMany({
        where: { learnerId: exam.learnerId, type: 'PRACTICAL', result: 'PASSED' },
        select: { vehicleClassId: true },
      });
      const passedIds = new Set(passed.map((p) => p.vehicleClassId));
      suggestComplete =
        learner.status !== 'COMPLETED' && learner.vehicleClasses.every((v) => passedIds.has(v.vehicleClassId));
    }
    await this.notifyLearner(exam.learnerId, {
      type: 'exam.result',
      title: 'Exam result',
      body:
        input.result === 'PASSED'
          ? `Congratulations! You passed your ${EXAM_NAMES[exam.type]}.`
          : input.result === 'FAILED'
            ? `Your ${EXAM_NAMES[exam.type]} result is recorded. Talk to the school about the next attempt.`
            : `You were marked absent for your ${EXAM_NAMES[exam.type]}. Please contact the school.`,
      email: false,
    });
    return { exam: toExamDto(updated), suggestComplete };
  }

  async remove(examId: string) {
    const exam = await this.findExam(examId);
    if (exam.result !== 'SCHEDULED') throw new ConflictException('Exams with a result are kept in the history');
    const newer = await this.prisma.exam.count({
      where: { learnerId: exam.learnerId, type: exam.type, vehicleClassId: exam.vehicleClassId, attemptNo: { gt: exam.attemptNo } },
    });
    if (newer) throw new ConflictException('A later attempt exists, so this one can’t be removed');
    await this.prisma.$transaction(async (tx) => {
      await tx.exam.delete({ where: { id: examId } });
      await this.audit.record(
        {
          action: 'exam.cancelled',
          entityType: 'learner',
          entityId: exam.learnerId,
          before: { examId, type: exam.type, examDate: dateOnly(exam.examDate), attemptNo: exam.attemptNo },
        },
        tx,
      );
    });
  }

  // ─── Readiness ───────────────────────────────────────────────────────────

  private async readiness(
    learner: Awaited<ReturnType<ExamsService['findLearner']>>,
    exams: ExamRow[],
  ): Promise<ReadinessItem[]> {
    const [lessons, courses] = await Promise.all([
      this.prisma.booking.aggregate({
        where: { learnerId: learner.id, status: 'COMPLETED' },
        _count: true,
        _sum: { actualMinutes: true },
      }),
      STUDY_STATUSES.includes(learner.status)
        ? this.prisma.course.findMany({
            where: visibleCoursesWhere(learner.schoolId, learner.vehicleClasses.map((v) => v.vehicleClassId)),
            include: { ...courseInclude, lessons: { include: { progress: { where: { learnerId: learner.id } } } } },
          })
        : Promise.resolve([]),
    ]);

    const written = exams.find((e) => e.type === 'WRITTEN' && e.result === 'PASSED');
    const lastMock = exams.find((e) => e.type === 'MOCK' && e.result !== 'SCHEDULED');
    const coursesDone = courses.filter((c) => {
      const counted = countedLessons(c.lessons);
      return counted.length > 0 && counted.every((l) => l.progress.some((p) => p.completedAt));
    }).length;
    const practicalPassed = exams.filter((e) => e.type === 'PRACTICAL' && e.result === 'PASSED').map((e) => e.vehicleClass?.code);
    const classes = await this.prisma.vehicleClass.findMany({
      where: { id: { in: learner.vehicleClasses.map((v) => v.vehicleClassId) } },
      select: { code: true },
      orderBy: { sortOrder: 'asc' },
    });
    const minutes = lessons._sum.actualMinutes ?? 0;

    return [
      {
        key: 'written',
        label: 'Written exam passed',
        done: !!written,
        detail: written ? `Passed on ${dateOnly(written.examDate)}` : 'Not passed yet',
      },
      {
        key: 'lessons',
        label: 'Driving lessons',
        done: lessons._count > 0,
        detail: `${lessons._count} completed (${(minutes / 60).toFixed(1)} h driven)`,
      },
      {
        key: 'courses',
        label: 'Online courses finished',
        done: courses.length > 0 && coursesDone === courses.length,
        detail: courses.length ? `${coursesDone} of ${courses.length} finished` : 'No courses for this learner',
      },
      {
        key: 'mock',
        label: 'Latest mock test passed',
        done: lastMock?.result === 'PASSED',
        detail: lastMock
          ? `${lastMock.result === 'PASSED' ? 'Passed' : lastMock.result === 'FAILED' ? 'Failed' : 'Absent'} on ${dateOnly(lastMock.examDate)}${
              lastMock.score != null ? ` (${lastMock.score}${lastMock.scoreOutOf ? `/${lastMock.scoreOutOf}` : ''})` : ''
            }`
          : 'No mock test yet',
      },
      {
        key: 'practical',
        label: 'Trial passed',
        done: classes.length > 0 && classes.every((c) => practicalPassed.includes(c.code)),
        detail: classes.map((c) => `${c.code}: ${practicalPassed.includes(c.code) ? 'passed' : 'not yet'}`).join(' · ') || '—',
      },
    ];
  }

  // ─── Helpers ─────────────────────────────────────────────────────────────

  private async notifyLearner(learnerId: string, n: { type: string; title: string; body: string; email: boolean }) {
    const actor = this.auth.requireUser();
    const learner = await this.prisma.learner.findUnique({ where: { id: learnerId }, select: { userId: true } });
    await this.notifications.notify({ schoolId: actor.schoolId, userIds: [learner?.userId], link: '/portal/exams', ...n });
  }

  private async findLearner(id: string) {
    const actor = this.auth.requireUser();
    const learner = await this.prisma.learner.findFirst({
      where: { id, schoolId: actor.schoolId, deletedAt: null },
      select: { id: true, schoolId: true, status: true, vehicleClasses: { select: { vehicleClassId: true } } },
    });
    if (!learner) throw new NotFoundException('Learner not found');
    return learner;
  }

  private async findExam(id: string) {
    const actor = this.auth.requireUser();
    const exam = await this.prisma.exam.findFirst({ where: { id, schoolId: actor.schoolId } });
    if (!exam) throw new NotFoundException('Exam not found');
    return exam;
  }

  private async resolveClass(code: string) {
    const vehicleClass = await this.prisma.vehicleClass.findUnique({ where: { code } });
    if (!vehicleClass) throw new BadRequestException(`Unknown vehicle class: ${code}`);
    return vehicleClass;
  }
}
