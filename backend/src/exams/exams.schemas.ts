import { z } from 'zod';

const isoDate = z.iso.date();
const time = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:MM')
  .nullish();
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));
const classCode = z.string().trim().toUpperCase().min(1).max(5);

export const EXAM_TYPES = ['WRITTEN', 'PRACTICAL', 'MOCK'] as const;

export const createExamSchema = z
  .object({
    type: z.enum(EXAM_TYPES),
    vehicleClass: classCode.nullish(),
    examDate: isoDate,
    startTime: time,
    venue: optionalText(200),
    notes: optionalText(1000),
  })
  .superRefine((v, ctx) => {
    if (v.type === 'PRACTICAL' && !v.vehicleClass) {
      ctx.addIssue({ code: 'custom', path: ['vehicleClass'], message: 'Choose the vehicle class for the trial' });
    }
  });
export type CreateExam = z.infer<typeof createExamSchema>;

export const updateExamSchema = z.object({
  examDate: isoDate.optional(),
  startTime: time,
  venue: optionalText(200),
  notes: optionalText(1000),
});
export type UpdateExam = z.infer<typeof updateExamSchema>;

export const examResultSchema = z
  .object({
    result: z.enum(['PASSED', 'FAILED', 'ABSENT']),
    score: z.int().min(0).max(1000).nullish(),
    scoreOutOf: z.int().min(1).max(1000).nullish(),
    notes: optionalText(1000),
  })
  .superRefine((v, ctx) => {
    if (v.score != null && v.scoreOutOf != null && v.score > v.scoreOutOf) {
      ctx.addIssue({ code: 'custom', path: ['score'], message: 'The score can’t be more than the total' });
    }
    if (v.result === 'ABSENT' && v.score != null) {
      ctx.addIssue({ code: 'custom', path: ['score'], message: 'An absent learner has no score' });
    }
  });
export type ExamResultInput = z.infer<typeof examResultSchema>;

export const listExamsSchema = z
  .object({
    from: isoDate,
    to: isoDate,
    type: z.enum(EXAM_TYPES).optional(),
    result: z.enum(['SCHEDULED', 'PASSED', 'FAILED', 'ABSENT']).optional(),
  })
  .refine((v) => v.from <= v.to, { message: '"from" must be on or before "to"', path: ['to'] })
  .refine((v) => (Date.parse(v.to) - Date.parse(v.from)) / 86_400_000 <= 366, {
    message: 'Choose at most one year',
    path: ['to'],
  });
export type ListExams = z.infer<typeof listExamsSchema>;
