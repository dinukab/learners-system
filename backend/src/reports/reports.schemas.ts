import { z } from 'zod';

const isoDate = z.iso.date();

/** A date range in school time, at most about two years. */
export const rangeSchema = z
  .object({ from: isoDate, to: isoDate })
  .refine((v) => v.from <= v.to, { message: '"from" must be on or before "to"', path: ['to'] })
  .refine((v) => (Date.parse(v.to) - Date.parse(v.from)) / 86_400_000 <= 731, {
    message: 'Choose at most two years',
    path: ['to'],
  });
export type Range = z.infer<typeof rangeSchema>;
