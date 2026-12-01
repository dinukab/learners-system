import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { RequirePermission } from '../rbac/require-permission.decorator';
import { ExamsService } from './exams.service';
import {
  createExamSchema,
  examResultSchema,
  listExamsSchema,
  updateExamSchema,
  type CreateExam,
  type ExamResultInput,
  type ListExams,
  type UpdateExam,
} from './exams.schemas';

const uuid = z.uuid();

@Controller()
export class ExamsController {
  constructor(private readonly exams: ExamsService) {}

  @Get('exams')
  @RequirePermission('exam.read')
  list(@Query({ schema: listExamsSchema }) query: ListExams) {
    return this.exams.list(query);
  }

  @Get('learners/:id/exams')
  @RequirePermission('exam.read')
  forLearner(@Param('id', { schema: uuid }) id: string) {
    return this.exams.forLearner(id);
  }

  @Post('learners/:id/exams')
  @RequirePermission('exam.manage')
  schedule(@Param('id', { schema: uuid }) id: string, @Body({ schema: createExamSchema }) body: CreateExam) {
    return this.exams.schedule(id, body);
  }

  @Patch('exams/:id')
  @RequirePermission('exam.manage')
  update(@Param('id', { schema: uuid }) id: string, @Body({ schema: updateExamSchema }) body: UpdateExam) {
    return this.exams.update(id, body);
  }

  @Post('exams/:id/result')
  @HttpCode(200)
  @RequirePermission('exam.manage')
  result(@Param('id', { schema: uuid }) id: string, @Body({ schema: examResultSchema }) body: ExamResultInput) {
    return this.exams.recordResult(id, body);
  }

  @Delete('exams/:id')
  @HttpCode(204)
  @RequirePermission('exam.manage')
  async remove(@Param('id', { schema: uuid }) id: string) {
    await this.exams.remove(id);
  }

  @Get('me/exams')
  @RequirePermission('portal.access')
  mine() {
    return this.exams.mine();
  }
}
