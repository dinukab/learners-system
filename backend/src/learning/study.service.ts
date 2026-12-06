import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  countedLessons,
  courseInclude,
  STUDY_STATUSES,
  toCourseDto,
  toLessonDto,
  visibleCoursesWhere,
  type CourseRow,
} from './courses.service';
import { cleanRanges, mergeRanges, readRanges, totalSeconds } from './watch-ranges';
import type { ProgressInput } from './learning.schemas';

/** Share of a video that must be played for the lesson to count as done. */
export const COMPLETION_RATIO = 0.9;
/** Playback can run at up to 2× speed; a little slack covers network delay. */
const MAX_SPEED = 2;
const SLACK_SECONDS = 15;
/** A report can't claim more than this much real time, however long since the last one. */
const MAX_GAP_SECONDS = 300;

interface ProgressRow {
  lessonId: string;
  positionSeconds: number;
  watchedSeconds: number;
  completedAt: Date | null;
  updatedAt: Date;
}

interface LearnerRef {
  id: string;
  status: string;
  classIds: string[];
}

@Injectable()
export class StudyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly auth: AuthenticationContext,
  ) {}

  // ─── Learner portal ──────────────────────────────────────────────────────

  async myCourses() {
    const learner = await this.portalLearner();
    if (!STUDY_STATUSES.includes(learner.status as never)) return [];
    return this.coursesWithProgress(learner);
  }

  async myCourse(courseId: string) {
    const learner = await this.portalLearner();
    const course = await this.openCourse(learner, courseId);
    const progress = await this.progressRows(learner.id, course.lessons.map((l) => l.id));
    return courseDetail(course, progress);
  }

  /**
   * Heartbeat from the video player. Only stretches that fit in the time since
   * the last report count, so skipping ahead or a forged request can't finish a lesson.
   */
  async recordProgress(lessonId: string, input: ProgressInput) {
    const learner = await this.portalLearner();
    const actor = this.auth.requireUser();
    const lesson = await this.prisma.courseLesson.findFirst({
      where: { id: lessonId, course: { schoolId: actor.schoolId } },
      select: { id: true, courseId: true, title: true, durationSeconds: true },
    });
    if (!lesson) throw new NotFoundException('Lesson not found');
    await this.openCourse(learner, lesson.courseId);

    const now = new Date();
    const current = await this.prisma.lessonProgress.findUnique({
      where: { learnerId_lessonId: { learnerId: learner.id, lessonId } },
    });
    const existing = readRanges(current?.watchedRanges);
    const incoming = cleanRanges(input.ranges, lesson.durationSeconds);
    const merged = mergeRanges([...existing, ...incoming]);
    const added = totalSeconds(merged) - totalSeconds(existing);

    const elapsed = current?.lastHeartbeatAt
      ? Math.min((now.getTime() - current.lastHeartbeatAt.getTime()) / 1000, MAX_GAP_SECONDS)
      : 0;
    const allowed = elapsed * MAX_SPEED + SLACK_SECONDS;
    const accepted = added <= allowed;
    const ranges = accepted ? merged : existing;
    const watchedSeconds = totalSeconds(ranges);
    const position = Math.min(Math.floor(input.positionSeconds), lesson.durationSeconds);
    const finishedNow =
      !current?.completedAt && watchedSeconds >= Math.ceil(lesson.durationSeconds * COMPLETION_RATIO);
    const completedAt = current?.completedAt ?? (finishedNow ? now : null);

    const saved = await this.prisma.$transaction(async (tx) => {
      const row = await tx.lessonProgress.upsert({
        where: { learnerId_lessonId: { learnerId: learner.id, lessonId } },
        create: {
          learnerId: learner.id,
          lessonId,
          positionSeconds: position,
          watchedRanges: ranges,
          watchedSeconds,
          completedAt,
          lastHeartbeatAt: now,
        },
        update: { positionSeconds: position, watchedRanges: ranges, watchedSeconds, completedAt, lastHeartbeatAt: now },
      });
      if (finishedNow) {
        await this.audit.record(
          {
            action: 'learner.lesson_completed',
            entityType: 'learner',
            entityId: learner.id,
            after: { lessonId, lesson: lesson.title, courseId: lesson.courseId },
          },
          tx,
        );
      }
      return row;
    });

    return {
      lessonId,
      positionSeconds: saved.positionSeconds,
      watchedSeconds: saved.watchedSeconds,
      durationSeconds: lesson.durationSeconds,
      completedAt: saved.completedAt,
      justCompleted: finishedNow,
      accepted,
    };
  }

  // ─── Staff view of one learner ───────────────────────────────────────────

  async learnerLearning(learnerId: string) {
    const actor = this.auth.requireUser();
    const learner = await this.prisma.learner.findFirst({
      where: { id: learnerId, schoolId: actor.schoolId, deletedAt: null },
      select: { id: true, status: true, userId: true, vehicleClasses: { select: { vehicleClassId: true } } },
    });
    if (!learner) throw new NotFoundException('Learner not found');
    const ref = { id: learner.id, status: learner.status, classIds: learner.vehicleClasses.map((v) => v.vehicleClassId) };
    return {
      hasPortalAccount: !!learner.userId,
      canStudy: STUDY_STATUSES.includes(learner.status),
      courses: await this.coursesWithProgress(ref),
    };
  }

  // ─── Helpers ─────────────────────────────────────────────────────────────

  private async coursesWithProgress(learner: LearnerRef) {
    const actor = this.auth.requireUser();
    const courses = await this.prisma.course.findMany({
      where: visibleCoursesWhere(actor.schoolId, learner.classIds),
      include: courseInclude,
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
    const progress = await this.progressRows(
      learner.id,
      courses.flatMap((c) => c.lessons.map((l) => l.id)),
    );
    return courses.map((c) => {
      const detail = courseDetail(c, progress);
      const { lessons: _lessons, ...summary } = detail;
      return summary;
    });
  }

  private async progressRows(learnerId: string, lessonIds: string[]): Promise<Map<string, ProgressRow>> {
    if (lessonIds.length === 0) return new Map();
    const rows = await this.prisma.lessonProgress.findMany({
      where: { learnerId, lessonId: { in: lessonIds } },
      select: { lessonId: true, positionSeconds: true, watchedSeconds: true, completedAt: true, updatedAt: true },
    });
    return new Map(rows.map((r) => [r.lessonId, r]));
  }

  /** A published course this learner may study: 404 if hidden, 403 if not theirs. */
  private async openCourse(learner: LearnerRef, courseId: string): Promise<CourseRow> {
    const actor = this.auth.requireUser();
    const course = await this.prisma.course.findFirst({
      where: { id: courseId, schoolId: actor.schoolId, status: 'PUBLISHED' },
      include: courseInclude,
    });
    if (!course) throw new NotFoundException('Course not found');
    if (!STUDY_STATUSES.includes(learner.status as never)) {
      throw new ForbiddenException('Your registration is not active for online learning. Please contact the school.');
    }
    const assigned =
      course.audience === 'ALL' || course.vehicleClasses.some((v) => learner.classIds.includes(v.vehicleClassId));
    if (!assigned) throw new ForbiddenException('This course is not assigned to you');
    return course;
  }

  private async portalLearner(): Promise<LearnerRef> {
    const actor = this.auth.requireUser();
    const learner = await this.prisma.learner.findFirst({
      where: { userId: actor.id, schoolId: actor.schoolId, deletedAt: null },
      select: { id: true, status: true, vehicleClasses: { select: { vehicleClassId: true } } },
    });
    if (!learner) throw new NotFoundException('No learner record is linked to your account');
    return { id: learner.id, status: learner.status, classIds: learner.vehicleClasses.map((v) => v.vehicleClassId) };
  }
}

function courseDetail(course: CourseRow, progress: Map<string, ProgressRow>) {
  const counted = new Set(countedLessons(course.lessons).map((l) => l.id));
  const lessons = course.lessons.map((l) => {
    const p = progress.get(l.id);
    return {
      ...toLessonDto(l),
      progress: {
        positionSeconds: p?.positionSeconds ?? 0,
        watchedSeconds: p?.watchedSeconds ?? 0,
        completedAt: p?.completedAt ?? null,
      },
    };
  });
  const done = lessons.filter((l) => counted.has(l.id) && l.progress.completedAt).length;
  // Resume at the first unfinished lesson, or the first one.
  const next = lessons.find((l) => !l.progress.completedAt) ?? lessons[0];
  const touched = course.lessons.map((l) => progress.get(l.id)?.updatedAt).filter((d): d is Date => !!d);
  const { status: _s, sortOrder: _o, createdAt: _c, ...summary } = toCourseDto(course);
  return {
    ...summary,
    completedLessons: done,
    countedLessons: counted.size,
    percent: counted.size ? Math.round((done / counted.size) * 100) : 0,
    completed: counted.size > 0 && done === counted.size,
    nextLessonId: next?.id ?? null,
    lastActivityAt: touched.length ? new Date(Math.max(...touched.map((d) => d.getTime()))) : null,
    lessons,
  };
}
