import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import type { LearnerStatus, Prisma } from '../generated/prisma/client';
import type {
  CourseStatusInput,
  CreateCourse,
  CreateLesson,
  LessonOrder,
  UpdateCourse,
  UpdateLesson,
} from './learning.schemas';

/** Learners in these statuses can study online. */
export const STUDY_STATUSES: LearnerStatus[] = ['REGISTERED', 'ACTIVE', 'ON_HOLD', 'COMPLETED'];

export const courseInclude = {
  vehicleClasses: { include: { vehicleClass: { select: { code: true, name: true, sortOrder: true } } } },
  lessons: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
} satisfies Prisma.CourseInclude;

export type CourseRow = Prisma.CourseGetPayload<{ include: typeof courseInclude }>;
export type LessonRow = CourseRow['lessons'][number];

/** Which published courses a learner with these vehicle classes may open. */
export function visibleCoursesWhere(schoolId: string, classIds: string[]): Prisma.CourseWhereInput {
  return {
    schoolId,
    status: 'PUBLISHED',
    OR: [
      { audience: 'ALL' },
      { audience: 'VEHICLE_CLASSES', vehicleClasses: { some: { vehicleClassId: { in: classIds } } } },
    ],
  };
}

/** Lessons that decide completion: the required ones, or all when none are marked required. */
export function countedLessons<T extends { isRequired: boolean }>(lessons: T[]): T[] {
  const required = lessons.filter((l) => l.isRequired);
  return required.length ? required : lessons;
}

export function toLessonDto(l: LessonRow) {
  return {
    id: l.id,
    title: l.title,
    description: l.description,
    youtubeVideoId: l.youtubeVideoId,
    durationSeconds: l.durationSeconds,
    sortOrder: l.sortOrder,
    isRequired: l.isRequired,
  };
}

export function toCourseDto(c: CourseRow) {
  return {
    id: c.id,
    title: c.title,
    description: c.description,
    status: c.status,
    audience: c.audience,
    sortOrder: c.sortOrder,
    vehicleClasses: c.vehicleClasses
      .map((v) => v.vehicleClass)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map(({ code, name }) => ({ code, name })),
    lessonCount: c.lessons.length,
    totalSeconds: c.lessons.reduce((sum, l) => sum + l.durationSeconds, 0),
    publishedAt: c.publishedAt,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

@Injectable()
export class CoursesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly auth: AuthenticationContext,
    private readonly notifications: NotificationsService,
  ) {}

  async list() {
    const actor = this.auth.requireUser();
    const rows = await this.prisma.course.findMany({
      where: { schoolId: actor.schoolId },
      include: courseInclude,
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
    return rows.map(toCourseDto);
  }

  async get(id: string) {
    const course = await this.findInSchool(id);
    return { ...toCourseDto(course), lessons: course.lessons.map(toLessonDto) };
  }

  async create(input: CreateCourse) {
    const actor = this.auth.requireUser();
    const classIds = await this.resolveClasses(input.audience === 'VEHICLE_CLASSES' ? input.vehicleClasses : []);
    const last = await this.prisma.course.aggregate({ where: { schoolId: actor.schoolId }, _max: { sortOrder: true } });
    const course = await this.prisma.$transaction(async (tx) => {
      const created = await tx.course.create({
        data: {
          schoolId: actor.schoolId,
          title: input.title,
          description: input.description,
          audience: input.audience,
          sortOrder: input.sortOrder ?? (last._max.sortOrder ?? -1) + 1,
          createdById: actor.id,
          vehicleClasses: { create: classIds.map((vehicleClassId) => ({ vehicleClassId })) },
        },
      });
      await this.audit.record(
        { action: 'course.created', entityType: 'course', entityId: created.id, after: { ...input } },
        tx,
      );
      return created;
    });
    return this.get(course.id);
  }

  async update(id: string, input: UpdateCourse) {
    const current = await this.findInSchool(id);
    const audience = input.audience ?? current.audience;
    const codes = input.vehicleClasses ?? current.vehicleClasses.map((v) => v.vehicleClass.code);
    if (audience === 'VEHICLE_CLASSES' && codes.length === 0) {
      throw new BadRequestException('Choose at least one vehicle class');
    }
    const classesChanged = input.vehicleClasses !== undefined || input.audience !== undefined;
    const classIds = classesChanged ? await this.resolveClasses(audience === 'VEHICLE_CLASSES' ? codes : []) : null;
    const { vehicleClasses: _codes, ...fields } = input;

    await this.prisma.$transaction(async (tx) => {
      await tx.course.update({ where: { id }, data: fields });
      if (classIds) {
        await tx.courseVehicleClass.deleteMany({ where: { courseId: id } });
        await tx.courseVehicleClass.createMany({ data: classIds.map((vehicleClassId) => ({ courseId: id, vehicleClassId })) });
      }
      const before = toCourseDto(current);
      await this.audit.record(
        {
          action: 'course.updated',
          entityType: 'course',
          entityId: id,
          before: {
            title: before.title,
            description: before.description,
            audience: before.audience,
            vehicleClasses: before.vehicleClasses.map((v) => v.code),
          },
          after: input,
        },
        tx,
      );
    });
    return this.get(id);
  }

  async setStatus(id: string, { status }: CourseStatusInput) {
    const current = await this.findInSchool(id);
    if (status === current.status) return this.get(id);
    if (status === 'PUBLISHED') {
      if (current.lessons.length === 0) throw new BadRequestException('Add at least one lesson before publishing');
      if (current.audience === 'VEHICLE_CLASSES' && current.vehicleClasses.length === 0) {
        throw new BadRequestException('Choose at least one vehicle class before publishing');
      }
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.course.update({
        where: { id },
        data: { status, ...(status === 'PUBLISHED' ? { publishedAt: new Date() } : {}) },
      });
      await this.audit.record(
        {
          action: status === 'PUBLISHED' ? 'course.published' : status === 'ARCHIVED' ? 'course.archived' : 'course.unpublished',
          entityType: 'course',
          entityId: id,
          before: { status: current.status },
          after: { status },
        },
        tx,
      );
    });
    if (status === 'PUBLISHED') await this.announce(current);
    return this.get(id);
  }

  /** In-app note to the learners a newly published course is for (once per course). */
  private async announce(course: CourseRow) {
    const actor = this.auth.requireUser();
    const learners = await this.prisma.learner.findMany({
      where: {
        schoolId: actor.schoolId,
        deletedAt: null,
        status: { in: STUDY_STATUSES },
        userId: { not: null },
        ...(course.audience === 'VEHICLE_CLASSES'
          ? { vehicleClasses: { some: { vehicleClassId: { in: course.vehicleClasses.map((v) => v.vehicleClassId) } } } }
          : {}),
      },
      select: { userId: true },
    });
    await this.notifications.notify({
      schoolId: actor.schoolId,
      userIds: learners.map((l) => l.userId),
      type: 'course.published',
      title: 'New online course',
      body: `“${course.title}” is ready to watch (${course.lessons.length} ${course.lessons.length === 1 ? 'video' : 'videos'}).`,
      link: `/portal/courses/${course.id}`,
      dedupeKey: `course-published:${course.id}`,
    });
  }

  /** Only courses nobody has started can be deleted; others are archived. */
  async remove(id: string) {
    const current = await this.findInSchool(id);
    const started = await this.prisma.lessonProgress.count({ where: { lesson: { courseId: id } } });
    if (started > 0) {
      throw new ConflictException('Learners have already watched this course. Archive it instead of deleting it.');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.course.delete({ where: { id } });
      await this.audit.record(
        { action: 'course.deleted', entityType: 'course', entityId: id, before: { title: current.title, status: current.status } },
        tx,
      );
    });
  }

  async addLesson(courseId: string, input: CreateLesson) {
    const course = await this.findInSchool(courseId);
    const sortOrder = (course.lessons.at(-1)?.sortOrder ?? -1) + 1;
    await this.prisma.$transaction(async (tx) => {
      const lesson = await tx.courseLesson.create({
        data: {
          courseId,
          title: input.title,
          description: input.description,
          youtubeVideoId: input.youtubeUrl,
          durationSeconds: input.durationSeconds,
          isRequired: input.isRequired,
          sortOrder,
        },
      });
      await this.audit.record(
        {
          action: 'course.lesson_added',
          entityType: 'course',
          entityId: courseId,
          after: { lessonId: lesson.id, title: input.title, youtubeVideoId: input.youtubeUrl },
        },
        tx,
      );
    });
    return this.get(courseId);
  }

  async updateLesson(lessonId: string, input: UpdateLesson) {
    const lesson = await this.findLesson(lessonId);
    const { youtubeUrl, ...rest } = input;
    const videoChanged =
      (youtubeUrl !== undefined && youtubeUrl !== lesson.youtubeVideoId) ||
      (input.durationSeconds !== undefined && input.durationSeconds !== lesson.durationSeconds);

    await this.prisma.$transaction(async (tx) => {
      await tx.courseLesson.update({
        where: { id: lessonId },
        data: { ...rest, ...(youtubeUrl !== undefined ? { youtubeVideoId: youtubeUrl } : {}) },
      });
      // A different video: watched parts no longer match, but finished lessons stay finished.
      if (videoChanged) {
        await tx.lessonProgress.updateMany({
          where: { lessonId },
          data: { watchedRanges: [], watchedSeconds: 0, positionSeconds: 0 },
        });
      }
      await this.audit.record(
        {
          action: 'course.lesson_updated',
          entityType: 'course',
          entityId: lesson.courseId,
          before: {
            lessonId,
            title: lesson.title,
            youtubeVideoId: lesson.youtubeVideoId,
            durationSeconds: lesson.durationSeconds,
            isRequired: lesson.isRequired,
          },
          after: { lessonId, ...rest, ...(youtubeUrl !== undefined ? { youtubeVideoId: youtubeUrl } : {}) },
        },
        tx,
      );
    });
    return this.get(lesson.courseId);
  }

  async removeLesson(lessonId: string) {
    const lesson = await this.findLesson(lessonId);
    const course = await this.findInSchool(lesson.courseId);
    if (course.status === 'PUBLISHED' && course.lessons.length === 1) {
      throw new BadRequestException('A published course needs at least one lesson. Unpublish it first.');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.courseLesson.delete({ where: { id: lessonId } });
      await this.audit.record(
        {
          action: 'course.lesson_removed',
          entityType: 'course',
          entityId: lesson.courseId,
          before: { lessonId, title: lesson.title, youtubeVideoId: lesson.youtubeVideoId },
        },
        tx,
      );
    });
    return this.get(lesson.courseId);
  }

  async reorderLessons(courseId: string, { lessonIds }: LessonOrder) {
    const course = await this.findInSchool(courseId);
    const existing = new Set(course.lessons.map((l) => l.id));
    if (lessonIds.length !== existing.size || new Set(lessonIds).size !== lessonIds.length || !lessonIds.every((id) => existing.has(id))) {
      throw new BadRequestException('Send every lesson of the course exactly once');
    }
    await this.prisma.$transaction(
      lessonIds.map((id, index) => this.prisma.courseLesson.update({ where: { id }, data: { sortOrder: index } })),
    );
    return this.get(courseId);
  }

  /** Every learner who can see the course, with how far they got. */
  async progress(courseId: string) {
    const actor = this.auth.requireUser();
    const course = await this.findInSchool(courseId);
    const counted = countedLessons(course.lessons);
    const classIds = course.vehicleClasses.map((v) => v.vehicleClassId);
    const learners = await this.prisma.learner.findMany({
      where: {
        schoolId: actor.schoolId,
        deletedAt: null,
        status: { in: STUDY_STATUSES },
        ...(course.audience === 'VEHICLE_CLASSES' ? { vehicleClasses: { some: { vehicleClassId: { in: classIds } } } } : {}),
      },
      select: {
        id: true,
        registrationNo: true,
        nameWithInitials: true,
        userId: true,
        lessonProgress: {
          where: { lesson: { courseId } },
          select: { lessonId: true, completedAt: true, watchedSeconds: true, updatedAt: true },
        },
      },
      orderBy: { registrationNo: 'asc' },
    });
    const countedIds = new Set(counted.map((l) => l.id));
    return {
      course: { id: course.id, title: course.title, status: course.status, countedLessons: counted.length },
      learners: learners.map((l) => {
        const done = l.lessonProgress.filter((p) => p.completedAt && countedIds.has(p.lessonId)).length;
        const lastActivityAt = l.lessonProgress.reduce<Date | null>(
          (max, p) => (!max || p.updatedAt > max ? p.updatedAt : max),
          null,
        );
        return {
          learnerId: l.id,
          registrationNo: l.registrationNo,
          nameWithInitials: l.nameWithInitials,
          hasPortalAccount: !!l.userId,
          completedLessons: done,
          countedLessons: counted.length,
          percent: counted.length ? Math.round((done / counted.length) * 100) : 0,
          completed: counted.length > 0 && done === counted.length,
          started: l.lessonProgress.length > 0,
          lastActivityAt,
        };
      }),
    };
  }

  async findInSchool(id: string): Promise<CourseRow> {
    const actor = this.auth.requireUser();
    const course = await this.prisma.course.findFirst({ where: { id, schoolId: actor.schoolId }, include: courseInclude });
    if (!course) throw new NotFoundException('Course not found');
    return course;
  }

  private async findLesson(id: string) {
    const actor = this.auth.requireUser();
    const lesson = await this.prisma.courseLesson.findFirst({ where: { id, course: { schoolId: actor.schoolId } } });
    if (!lesson) throw new NotFoundException('Lesson not found');
    return lesson;
  }

  private async resolveClasses(codes: string[]): Promise<string[]> {
    const unique = [...new Set(codes)];
    if (unique.length === 0) return [];
    const rows = await this.prisma.vehicleClass.findMany({ where: { code: { in: unique }, isActive: true } });
    const missing = unique.filter((c) => !rows.some((r) => r.code === c));
    if (missing.length) throw new BadRequestException(`Unknown vehicle class: ${missing.join(', ')}`);
    return rows.map((r) => r.id);
  }
}
