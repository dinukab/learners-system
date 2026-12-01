import { z } from 'zod';
import { parseYouTubeId } from './youtube';

const text = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));

const classCodes = z.array(z.string().trim().toUpperCase().min(1).max(5)).max(20);

export const createCourseSchema = z
  .object({
    title: text(150),
    description: optionalText(5000),
    audience: z.enum(['ALL', 'VEHICLE_CLASSES']).default('ALL'),
    vehicleClasses: classCodes.default([]),
    sortOrder: z.int().min(0).max(10_000).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.audience === 'VEHICLE_CLASSES' && v.vehicleClasses.length === 0) {
      ctx.addIssue({ code: 'custom', path: ['vehicleClasses'], message: 'Choose at least one vehicle class' });
    }
  });
export type CreateCourse = z.infer<typeof createCourseSchema>;

export const updateCourseSchema = z.object({
  title: text(150).optional(),
  description: optionalText(5000),
  audience: z.enum(['ALL', 'VEHICLE_CLASSES']).optional(),
  vehicleClasses: classCodes.optional(),
  sortOrder: z.int().min(0).max(10_000).optional(),
});
export type UpdateCourse = z.infer<typeof updateCourseSchema>;

export const courseStatusSchema = z.object({ status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']) });
export type CourseStatusInput = z.infer<typeof courseStatusSchema>;

const youtube = z
  .string()
  .trim()
  .min(1, 'Paste the YouTube link')
  .max(500)
  .transform((value, ctx) => {
    const id = parseYouTubeId(value);
    if (!id) {
      ctx.addIssue({ code: 'custom', message: 'That is not a YouTube video link' });
      return z.NEVER;
    }
    return id;
  });

export const createLessonSchema = z.object({
  title: text(150),
  description: optionalText(5000),
  youtubeUrl: youtube,
  /** Up to 6 hours. */
  durationSeconds: z.int().min(1).max(6 * 3600),
  isRequired: z.boolean().default(true),
});
export type CreateLesson = z.infer<typeof createLessonSchema>;

export const updateLessonSchema = z.object({
  title: text(150).optional(),
  description: optionalText(5000),
  youtubeUrl: youtube.optional(),
  durationSeconds: z.int().min(1).max(6 * 3600).optional(),
  isRequired: z.boolean().optional(),
});
export type UpdateLesson = z.infer<typeof updateLessonSchema>;

export const lessonOrderSchema = z.object({ lessonIds: z.array(z.uuid()).min(1).max(500) });
export type LessonOrder = z.infer<typeof lessonOrderSchema>;

export const progressSchema = z.object({
  positionSeconds: z.number().min(0).max(6 * 3600),
  /** Stretches played since the last report, in seconds of video. */
  ranges: z
    .array(z.tuple([z.number().min(0).max(6 * 3600), z.number().min(0).max(6 * 3600)]))
    .max(200)
    .default([]),
});
export type ProgressInput = z.infer<typeof progressSchema>;
