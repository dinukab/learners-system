import { z } from 'zod';
import { paginationSchema } from '../common/pagination';
import { DISTRICTS, isValidNic, normalizeNic, normalizePhone } from './sri-lanka';

/** Optional text: blank becomes null, so the same schema clears a field on update. */
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => (v ? v : v === undefined ? undefined : null));

const phone = z
  .string()
  .trim()
  .nullable()
  .optional()
  .transform((v) => (v ? normalizePhone(v) : v === undefined ? undefined : null))
  .refine((v) => v == null || /^0\d{9}$|^\d{7,15}$/.test(v), 'Enter a valid phone number');

const isoDate = z.iso.date('Enter a valid date');

const base = z.object({
  paperRegNo: text(30),
  registeredOn: isoDate.optional(),
  fullName: z.string().trim().min(3, 'Enter the full name').max(200),
  nameWithInitials: z.string().trim().min(2, 'Enter the name with initials').max(120),
  vehicleClasses: z
    .array(z.string().trim().toUpperCase().max(5))
    .min(1, 'Choose at least one vehicle class')
    .max(13),
  personalAddress: z.string().trim().min(5, 'Enter the address').max(300),
  officeAddress: text(300),
  telephone: phone,
  mobile: phone,
  email: z
    .email('Enter a valid email address')
    .max(254)
    .nullable()
    .optional()
    .or(z.literal('').transform(() => null)),
  nic: z
    .string()
    .trim()
    .nullable()
    .optional()
    .transform((v) => (v ? normalizeNic(v) : v === undefined ? undefined : null))
    .refine((v) => v == null || isValidNic(v), 'Enter a valid NIC number (e.g. 200012345678 or 001234567V)'),
  birthCertificateNo: text(30),
  drivingLicenceNo: text(30),
  dateOfBirth: isoDate,
  heightCm: z.coerce.number().int().min(50, 'Height looks wrong').max(250, 'Height looks wrong').nullable().optional(),
  nationality: text(50),
  district: z.enum(DISTRICTS, 'Choose a district'),
  dsOffice: text(100),
  olQualification: text(200),
  alQualification: text(200),
  occupation: text(100),
  notes: text(2000),
});

export const createLearnerSchema = base
  .extend({
    /** Email the learner a portal invitation (needs an email). */
    createPortalAccount: z.boolean().default(false),
  })
  .superRefine((v, ctx) => {
    if (!v.mobile && !v.telephone) {
      ctx.addIssue({ code: 'custom', path: ['mobile'], message: 'Enter a mobile or telephone number' });
    }
    if (!v.nic && !v.birthCertificateNo) {
      ctx.addIssue({ code: 'custom', path: ['nic'], message: 'Enter the NIC or birth certificate number' });
    }
    if (v.createPortalAccount && !v.email) {
      ctx.addIssue({ code: 'custom', path: ['email'], message: 'An email is needed for a portal account' });
    }
  });
export type CreateLearner = z.infer<typeof createLearnerSchema>;

export const updateLearnerSchema = base
  .partial()
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'Nothing to update');
export type UpdateLearner = z.infer<typeof updateLearnerSchema>;

export const LEARNER_STATUSES = ['LEAD', 'REGISTERED', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'WITHDRAWN'] as const;

export const changeStatusSchema = z.object({
  status: z.enum(LEARNER_STATUSES),
  reason: z.string().trim().max(500).optional(),
});
export type ChangeLearnerStatus = z.infer<typeof changeStatusSchema>;

export const listLearnersSchema = paginationSchema.extend({
  search: z.string().trim().max(100).optional(),
  status: z.enum(LEARNER_STATUSES).optional(),
  vehicleClass: z.string().trim().toUpperCase().max(5).optional(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  district: z.enum(DISTRICTS).optional(),
  /** Registration date range, inclusive (YYYY-MM-DD). */
  registeredFrom: isoDate.optional(),
  registeredTo: isoDate.optional(),
  sort: z.enum(['registrationNo', 'name', 'createdAt']).default('registrationNo'),
  order: z.enum(['asc', 'desc']).default('desc'),
}).refine(
  (v) => !v.registeredFrom || !v.registeredTo || v.registeredFrom <= v.registeredTo,
  { path: ['registeredTo'], message: 'The end date must be on or after the start date' },
);
export type ListLearners = z.infer<typeof listLearnersSchema>;

export const duplicateCheckSchema = z.object({
  nic: z.string().trim().max(20).optional().transform((v) => (v ? normalizeNic(v) : undefined)),
  birthCertificateNo: z.string().trim().max(30).optional(),
  mobile: z.string().trim().max(20).optional().transform((v) => (v ? normalizePhone(v) : undefined)),
  telephone: z.string().trim().max(20).optional().transform((v) => (v ? normalizePhone(v) : undefined)),
  email: z.string().trim().toLowerCase().max(254).optional(),
  fullName: z.string().trim().max(200).optional(),
  dateOfBirth: isoDate.optional(),
  excludeId: z.uuid().optional(),
});
export type DuplicateCheck = z.infer<typeof duplicateCheckSchema>;
