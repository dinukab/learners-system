/** Scheduling: types and school-time helpers. Times are stored in UTC and shown in the school's zone. */

export type BookingStatus = "REQUESTED" | "CONFIRMED" | "COMPLETED" | "CANCELLED" | "NO_SHOW";
export type Attendance = "PRESENT" | "LATE" | "ABSENT";
export type VehicleStatus = "AVAILABLE" | "MAINTENANCE" | "UNAVAILABLE" | "RETIRED";

export interface Booking {
  id: string;
  status: BookingStatus;
  startAt: string;
  endAt: string;
  durationMinutes: number;
  learner: {
    id: string;
    registrationNo: string;
    nameWithInitials: string;
    fullName: string;
    mobile: string | null;
    telephone: string | null;
  };
  instructor: { id: string; firstName: string; lastName: string };
  vehicle: { id: string; registrationNo: string; make: string; model: string; transmission: string } | null;
  vehicleClass: { code: string; name: string };
  location: string | null;
  notes: string | null;
  cancelReason: string | null;
  cancelledAt: string | null;
  rescheduleCount: number;
  attendance: Attendance | null;
  actualMinutes: number | null;
  attendanceNotes: string | null;
  attendanceRecordedAt: string | null;
  feedbackRatings: Record<string, number> | null;
  feedbackNotes: string | null;
  feedbackAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LearnerBookings {
  bookings: Booking[];
  summary: { completedLessons: number; completedMinutes: number; upcomingLessons: number; missedLessons: number };
}

export interface WorkingHours {
  weekday: number;
  startMinute: number;
  endMinute: number;
}

export interface Instructor {
  id: string;
  userId: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  accountStatus: string;
  hasInstructorRole: boolean;
  isActive: boolean;
  licenceNo: string | null;
  licenceExpiry: string | null;
  instructorLicenceNo: string | null;
  instructorLicenceExpiry: string | null;
  notes: string | null;
  vehicleClasses: { code: string; name: string }[];
  workingHours: WorkingHours[];
  leave: { id: string; startAt: string; endAt: string; reason: string | null }[];
}

export interface Vehicle {
  id: string;
  registrationNo: string;
  make: string;
  model: string;
  year: number | null;
  vehicleClass: { code: string; name: string };
  transmission: "MANUAL" | "AUTOMATIC";
  status: VehicleStatus;
  insuranceExpiry: string | null;
  revenueLicenceExpiry: string | null;
  emissionTestExpiry: string | null;
  notes: string | null;
  warnings: { kind: string; date: string; expired: boolean }[];
  createdAt: string;
  updatedAt: string;
}

export interface MaintenanceRecord {
  id: string;
  type: string;
  performedOn: string;
  costCents: number | null;
  odometerKm: number | null;
  notes: string | null;
  nextDueOn: string | null;
}

export interface Availability {
  date: string;
  durationMinutes: number;
  closed: boolean;
  instructors: { id: string; firstName: string; lastName: string; onLeave: boolean; working: boolean }[];
  vehicles: { id: string; registrationNo: string; make: string; model: string; transmission: string }[];
  slots: { startAt: string; endAt: string; time: string; instructorIds: string[]; vehicleIds: string[] }[];
}

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const WEEKDAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export const BOOKING_STATUS_LABELS: Record<BookingStatus, string> = {
  REQUESTED: "Requested",
  CONFIRMED: "Booked",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  NO_SHOW: "Absent",
};

export const BOOKING_STATUS_STYLES: Record<BookingStatus, string> = {
  REQUESTED: "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-100",
  CONFIRMED: "border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-100",
  COMPLETED: "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-100",
  CANCELLED: "border-border bg-muted text-muted-foreground line-through",
  NO_SHOW: "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-100",
};

export const ATTENDANCE_LABELS: Record<Attendance, string> = {
  PRESENT: "Present",
  LATE: "Late",
  ABSENT: "Absent",
};

export const VEHICLE_STATUS_LABELS: Record<VehicleStatus, string> = {
  AVAILABLE: "Available",
  MAINTENANCE: "In maintenance",
  UNAVAILABLE: "Unavailable",
  RETIRED: "Retired",
};

export const FEEDBACK_SKILLS: [key: string, label: string][] = [
  ["vehicleControl", "Vehicle control"],
  ["steering", "Steering"],
  ["gearsAndClutch", "Gears & clutch"],
  ["observation", "Observation & mirrors"],
  ["roadRules", "Road rules & signs"],
  ["parking", "Parking & reversing"],
  ["confidence", "Confidence"],
];

export const MAINTENANCE_TYPES: [string, string][] = [
  ["SERVICE", "Service"],
  ["REPAIR", "Repair"],
  ["TYRES", "Tyres"],
  ["INSPECTION", "Inspection"],
  ["OTHER", "Other"],
];

/** 510 → "08:30" */
export function formatMinute(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}

/** "08:30" → 510 */
export function parseTime(value: string): number {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
}

/** Today's date (YYYY-MM-DD) in a time zone. */
export function todayIn(timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date());
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function weekdayOf(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Monday of the week containing `date`. */
export function startOfWeek(date: string): string {
  const wd = weekdayOf(date);
  return addDays(date, wd === 0 ? -6 : 1 - wd);
}

function offsetMs(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(instant);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** UTC instant (ISO) for a school-time date and minute of day. */
export function zonedToUtc(date: string, minuteOfDay: number, timeZone: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const naive = Date.UTC(y, m - 1, d, 0, minuteOfDay);
  let utc = naive - offsetMs(new Date(naive), timeZone);
  utc = naive - offsetMs(new Date(utc), timeZone);
  return new Date(utc).toISOString();
}

/** School-time date and minute of day for an instant. */
export function utcToZoned(value: string | Date, timeZone: string): { date: string; minute: number } {
  const instant = new Date(value);
  const local = new Date(instant.getTime() + offsetMs(instant, timeZone));
  return { date: local.toISOString().slice(0, 10), minute: local.getUTCHours() * 60 + local.getUTCMinutes() };
}

/** "08:30" in the school's zone. */
export function formatTime(value: string | Date, timeZone: string): string {
  return formatMinute(utcToZoned(value, timeZone).minute);
}

/** "Mon 7 Dec" */
export function formatDayLabel(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, d)),
  );
}

/** "Monday 7 December 2026" */
export function formatLongDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

export function fullName(p: { firstName: string; lastName: string }): string {
  return `${p.firstName} ${p.lastName}`.trim();
}

/** Cents → "Rs 12,500.00" */
export function formatMoney(cents: number | null | undefined): string {
  if (cents == null) return "—";
  return `Rs ${(cents / 100).toLocaleString("en-LK", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
