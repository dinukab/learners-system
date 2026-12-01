import { z } from 'zod';

const isoDate = z.iso.date('Enter a valid date');
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => (v ? v : v === undefined ? undefined : null));
const optionalDate = isoDate
  .nullable()
  .optional()
  .or(z.literal('').transform(() => null));
const classCodes = z.array(z.string().trim().toUpperCase().max(5)).max(13);
const minute = z.number().int().min(0).max(1440);

// ── Instructors ───────────────────────────────────────────────────────────────

export const workingHoursSchema = z
  .array(
    z
      .object({ weekday: z.number().int().min(0).max(6), startMinute: minute, endMinute: minute })
      .refine((h) => h.endMinute > h.startMinute, 'End time must be after start time'),
  )
  .max(28)
  .superRefine((hours, ctx) => {
    for (let i = 0; i < hours.length; i++) {
      for (let j = i + 1; j < hours.length; j++) {
        const a = hours[i];
        const b = hours[j];
        if (a.weekday === b.weekday && a.startMinute < b.endMinute && b.startMinute < a.endMinute) {
          ctx.addIssue({ code: 'custom', path: [j], message: 'Working hours overlap on the same day' });
        }
      }
    }
  });
export type WorkingHoursInput = z.infer<typeof workingHoursSchema>;

const instructorFields = {
  licenceNo: optionalText(30),
  licenceExpiry: optionalDate,
  instructorLicenceNo: optionalText(30),
  instructorLicenceExpiry: optionalDate,
  vehicleClasses: classCodes,
  notes: optionalText(1000),
};

export const createInstructorSchema = z.object({
  userId: z.uuid(),
  ...instructorFields,
  vehicleClasses: classCodes.min(1, 'Choose at least one vehicle class'),
  /** Defaults to the school's opening hours. */
  workingHours: workingHoursSchema.optional(),
});
export type CreateInstructor = z.infer<typeof createInstructorSchema>;

export const updateInstructorSchema = z
  .object({ ...instructorFields, isActive: z.boolean() })
  .partial()
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'Nothing to update');
export type UpdateInstructor = z.infer<typeof updateInstructorSchema>;

export const leaveSchema = z
  .object({
    startAt: z.iso.datetime({ offset: true }),
    endAt: z.iso.datetime({ offset: true }),
    reason: z.string().trim().max(300).optional(),
  })
  .refine((v) => new Date(v.endAt) > new Date(v.startAt), {
    message: 'Leave must end after it starts',
    path: ['endAt'],
  });
export type LeaveInput = z.infer<typeof leaveSchema>;

// ── Vehicles ─────────────────────────────────────────────────────────────────

const vehicleFields = {
  registrationNo: z
    .string()
    .trim()
    .min(2, 'Enter the registration number')
    .max(20)
    .transform((v) => v.toUpperCase().replace(/\s+/g, ' ')),
  make: z.string().trim().min(1, 'Enter the make').max(50),
  model: z.string().trim().min(1, 'Enter the model').max(50),
  year: z.number().int().min(1950).max(2100).nullable().optional(),
  vehicleClass: z.string().trim().toUpperCase().max(5),
  transmission: z.enum(['MANUAL', 'AUTOMATIC']),
  insuranceExpiry: optionalDate,
  revenueLicenceExpiry: optionalDate,
  emissionTestExpiry: optionalDate,
  notes: optionalText(1000),
};

export const VEHICLE_STATUSES = ['AVAILABLE', 'MAINTENANCE', 'UNAVAILABLE', 'RETIRED'] as const;

export const createVehicleSchema = z.object(vehicleFields);
export type CreateVehicle = z.infer<typeof createVehicleSchema>;

export const updateVehicleSchema = z
  .object({ ...vehicleFields, status: z.enum(VEHICLE_STATUSES) })
  .partial()
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'Nothing to update');
export type UpdateVehicle = z.infer<typeof updateVehicleSchema>;

export const MAINTENANCE_TYPES = ['SERVICE', 'REPAIR', 'TYRES', 'INSPECTION', 'OTHER'] as const;

export const maintenanceSchema = z.object({
  type: z.enum(MAINTENANCE_TYPES),
  performedOn: isoDate,
  costCents: z.number().int().min(0).max(100_000_000).nullable().optional(),
  odometerKm: z.number().int().min(0).max(5_000_000).nullable().optional(),
  notes: optionalText(1000),
  nextDueOn: optionalDate,
});
export type MaintenanceInput = z.infer<typeof maintenanceSchema>;

// ── Bookings ─────────────────────────────────────────────────────────────────

const duration = z.number().int().min(15).max(240).multipleOf(15, 'Use steps of 15 minutes');

export const availabilitySchema = z.object({
  date: isoDate,
  vehicleClass: z.string().trim().toUpperCase().max(5),
  durationMinutes: z.coerce.number().int().min(15).max(240).optional(),
  learnerId: z.uuid().optional(),
  /** Ignore this booking when checking clashes (rescheduling). */
  excludeBookingId: z.uuid().optional(),
});
export type AvailabilityQuery = z.infer<typeof availabilitySchema>;

export const createBookingSchema = z.object({
  learnerId: z.uuid(),
  vehicleClass: z.string().trim().toUpperCase().max(5),
  startAt: z.iso.datetime({ offset: true }),
  durationMinutes: duration.optional(),
  instructorId: z.uuid(),
  vehicleId: z.uuid().nullable().optional(),
  location: z.string().trim().max(200).optional(),
  notes: z.string().trim().max(1000).optional(),
});
export type CreateBooking = z.infer<typeof createBookingSchema>;

export const rescheduleSchema = z.object({
  startAt: z.iso.datetime({ offset: true }),
  durationMinutes: duration.optional(),
  instructorId: z.uuid().optional(),
  vehicleId: z.uuid().nullable().optional(),
  reason: z.string().trim().min(3, 'Give a reason').max(500),
});
export type RescheduleBooking = z.infer<typeof rescheduleSchema>;

export const cancelSchema = z.object({
  reason: z.string().trim().min(3, 'Give a reason').max(500),
});

export const attendanceSchema = z.object({
  attendance: z.enum(['PRESENT', 'LATE', 'ABSENT']),
  actualMinutes: z.number().int().min(0).max(480).optional(),
  notes: z.string().trim().max(1000).optional(),
});
export type AttendanceInput = z.infer<typeof attendanceSchema>;

export const FEEDBACK_SKILLS = [
  'vehicleControl',
  'steering',
  'gearsAndClutch',
  'observation',
  'roadRules',
  'parking',
  'confidence',
] as const;

export const feedbackSchema = z.object({
  ratings: z
    .partialRecord(z.enum(FEEDBACK_SKILLS), z.number().int().min(1).max(5))
    .refine((r) => Object.keys(r).length > 0, 'Rate at least one skill'),
  notes: z.string().trim().max(2000).optional(),
});
export type FeedbackInput = z.infer<typeof feedbackSchema>;

export const listBookingsSchema = z
  .object({
    from: z.iso.datetime({ offset: true }),
    to: z.iso.datetime({ offset: true }),
    instructorId: z.union([z.uuid(), z.literal('me')]).optional(),
    vehicleId: z.uuid().optional(),
    learnerId: z.uuid().optional(),
    status: z.enum(['REQUESTED', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'NO_SHOW']).optional(),
  })
  .refine((v) => new Date(v.to) > new Date(v.from), 'The range must end after it starts')
  .refine(
    (v) => new Date(v.to).getTime() - new Date(v.from).getTime() <= 62 * 24 * 3600 * 1000,
    'Ask for at most 62 days at a time',
  );
export type ListBookings = z.infer<typeof listBookingsSchema>;
