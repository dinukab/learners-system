import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put } from '@nestjs/common';
import { z } from 'zod';
import { RequirePermission } from '../rbac/require-permission.decorator';
import { CoursesService } from './courses.service';
import { StudyService } from './study.service';
import {
  courseStatusSchema,
  createCourseSchema,
  createLessonSchema,
  lessonOrderSchema,
  progressSchema,
  updateCourseSchema,
  updateLessonSchema,
  type CourseStatusInput,
  type CreateCourse,
  type CreateLesson,
  type LessonOrder,
  type ProgressInput,
  type UpdateCourse,
  type UpdateLesson,
} from './learning.schemas';

const uuid = z.uuid();

/** Course building for staff. */
@Controller('courses')
export class CoursesController {
  constructor(private readonly courses: CoursesService) {}

  @Get()
  @RequirePermission('course.read')
  list() {
    return this.courses.list();
  }

  @Get(':id')
  @RequirePermission('course.read')
  get(@Param('id', { schema: uuid }) id: string) {
    return this.courses.get(id);
  }

  @Post()
  @RequirePermission('course.manage')
  create(@Body({ schema: createCourseSchema }) body: CreateCourse) {
    return this.courses.create(body);
  }

  @Patch(':id')
  @RequirePermission('course.manage')
  update(@Param('id', { schema: uuid }) id: string, @Body({ schema: updateCourseSchema }) body: UpdateCourse) {
    return this.courses.update(id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermission('course.manage')
  async remove(@Param('id', { schema: uuid }) id: string) {
    await this.courses.remove(id);
  }

  @Post(':id/status')
  @HttpCode(200)
  @RequirePermission('course.publish')
  setStatus(@Param('id', { schema: uuid }) id: string, @Body({ schema: courseStatusSchema }) body: CourseStatusInput) {
    return this.courses.setStatus(id, body);
  }

  @Post(':id/lessons')
  @RequirePermission('course.manage')
  addLesson(@Param('id', { schema: uuid }) id: string, @Body({ schema: createLessonSchema }) body: CreateLesson) {
    return this.courses.addLesson(id, body);
  }

  @Put(':id/lesson-order')
  @RequirePermission('course.manage')
  reorder(@Param('id', { schema: uuid }) id: string, @Body({ schema: lessonOrderSchema }) body: LessonOrder) {
    return this.courses.reorderLessons(id, body);
  }

  @Get(':id/progress')
  @RequirePermission('learning.progress.read')
  progress(@Param('id', { schema: uuid }) id: string) {
    return this.courses.progress(id);
  }
}

@Controller()
export class LessonsController {
  constructor(
    private readonly courses: CoursesService,
    private readonly study: StudyService,
  ) {}

  @Patch('course-lessons/:id')
  @RequirePermission('course.manage')
  update(@Param('id', { schema: uuid }) id: string, @Body({ schema: updateLessonSchema }) body: UpdateLesson) {
    return this.courses.updateLesson(id, body);
  }

  @Delete('course-lessons/:id')
  @RequirePermission('course.manage')
  remove(@Param('id', { schema: uuid }) id: string) {
    return this.courses.removeLesson(id);
  }

  @Get('learners/:id/learning')
  @RequirePermission('learning.progress.read')
  learnerLearning(@Param('id', { schema: uuid }) id: string) {
    return this.study.learnerLearning(id);
  }

  // ─── Learner portal ──

  @Get('me/courses')
  @RequirePermission('portal.access')
  myCourses() {
    return this.study.myCourses();
  }

  @Get('me/courses/:id')
  @RequirePermission('portal.access')
  myCourse(@Param('id', { schema: uuid }) id: string) {
    return this.study.myCourse(id);
  }

  @Post('me/lessons/:id/progress')
  @HttpCode(200)
  @RequirePermission('portal.access')
  progress(@Param('id', { schema: uuid }) id: string, @Body({ schema: progressSchema }) body: ProgressInput) {
    return this.study.recordProgress(id, body);
  }
}
