/** Learner registration: types, bilingual labels (from the paper form) and helpers. */

export type LearnerStatus = "LEAD" | "REGISTERED" | "ACTIVE" | "ON_HOLD" | "COMPLETED" | "WITHDRAWN";

export interface Learner {
  id: string;
  registrationNo: string;
  paperRegNo: string | null;
  registeredOn: string;
  status: LearnerStatus;
  fullName: string;
  nameWithInitials: string;
  vehicleClasses: { code: string; name: string }[];
  personalAddress: string;
  officeAddress: string | null;
  telephone: string | null;
  mobile: string | null;
  email: string | null;
  nic: string | null;
  birthCertificateNo: string | null;
  drivingLicenceNo: string | null;
  sensitiveHidden: boolean;
  dateOfBirth: string;
  heightCm: number | null;
  nationality: string | null;
  district: string;
  dsOffice: string | null;
  olQualification: string | null;
  alQualification: string | null;
  occupation: string | null;
  notes: string | null;
  portalAccount: {
    userId: string;
    status: "INVITED" | "ACTIVE" | "SUSPENDED" | "DEACTIVATED";
    lastLoginAt: string | null;
    invitation: { sentAt: string; expiresAt: string; expired: boolean } | null;
  } | null;
  createdBy: { id: string; firstName: string; lastName: string } | null;
  createdAt: string;
  updatedAt: string;
}

export interface VehicleClass {
  code: string;
  name: string;
  description: string | null;
}

export interface DuplicateMatch {
  id: string;
  registrationNo: string;
  fullName: string;
  dateOfBirth: string;
  status: LearnerStatus;
  reasons: string[];
}

export interface TimelineEntry {
  id: string;
  action: string;
  createdAt: string;
  actor: { id: string; firstName: string; lastName: string } | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
}

/** Labels as printed on the school's registration form: [Sinhala, English]. */
export const LABELS = {
  registrationNo: ["ලියාපදිංචි අංකය", "Registration No"],
  paperRegNo: ["පැරණි ලියාපදිංචි අංකය", "Paper reg. No"],
  registeredOn: ["දිනය", "Date"],
  fullName: ["සම්පූර්ණ නම", "Full Name"],
  nameWithInitials: ["මුලකුරු සමඟ නම", "Name with Initials"],
  vehicleClasses: ["ඉල්ලුම් කරන වාහන පන්තිය", "Apply Classes of Vehicle"],
  personalAddress: ["පෞද්ගලික ලිපිනය", "Personal Address"],
  officeAddress: ["කාර්යාලීය ලිපිනය", "Office Address"],
  telephone: ["දුරකථන අංකය", "Telephone No"],
  mobile: ["ජංගම දුරකථන අංකය", "Mobile Phone No"],
  email: ["විද්‍යුත් තැපෑල", "Email"],
  nic: ["ජාතික හැඳුනුම්පත් අංකය", "National Identity Card No"],
  dateOfBirth: ["උපන් දිනය", "Date of Birth"],
  heightCm: ["උස (සෙ.මී.)", "Height (cm)"],
  nationality: ["ජාතිය", "Nationality"],
  birthCertificateNo: ["උප්පැන්න සහතිකයේ අංකය", "Birth Certificate No"],
  drivingLicenceNo: ["රියදුරු බලපත්‍ර අංකය", "DL No"],
  district: ["දිස්ත්‍රික්කය", "District"],
  dsOffice: ["ප්‍රාදේශීය ලේකම් කාර්යාලය", "D.S. Office"],
  education: ["අධ්‍යාපන සුදුසුකම්", "Educational Qualifications"],
  olQualification: ["අ.පො.ස. (සා.පෙළ)", "G.C.E. (O/L)"],
  alQualification: ["අ.පො.ස. (උ.පෙළ)", "G.C.E. (A/L)"],
  occupation: ["රැකියාව", "Job"],
  notes: ["සටහන්", "Notes"],
  signature: ["අත්සන", "Signature"],
} as const satisfies Record<string, readonly [string, string]>;

export type LabelKey = keyof typeof LABELS;

/** The 25 districts: [English (stored), Sinhala]. */
export const DISTRICTS: [string, string][] = [
  ["Ampara", "අම්පාර"],
  ["Anuradhapura", "අනුරාධපුරය"],
  ["Badulla", "බදුල්ල"],
  ["Batticaloa", "මඩකලපුව"],
  ["Colombo", "කොළඹ"],
  ["Galle", "ගාල්ල"],
  ["Gampaha", "ගම්පහ"],
  ["Hambantota", "හම්බන්තොට"],
  ["Jaffna", "යාපනය"],
  ["Kalutara", "කළුතර"],
  ["Kandy", "මහනුවර"],
  ["Kegalle", "කෑගල්ල"],
  ["Kilinochchi", "කිලිනොච්චිය"],
  ["Kurunegala", "කුරුණෑගල"],
  ["Mannar", "මන්නාරම"],
  ["Matale", "මාතලේ"],
  ["Matara", "මාතර"],
  ["Monaragala", "මොණරාගල"],
  ["Mullaitivu", "මුලතිව්"],
  ["Nuwara Eliya", "නුවරඑළිය"],
  ["Polonnaruwa", "පොළොන්නරුව"],
  ["Puttalam", "පුත්තලම"],
  ["Ratnapura", "රත්නපුර"],
  ["Trincomalee", "ත්‍රිකුණාමලය"],
  ["Vavuniya", "වවුනියාව"],
];

export const LEARNER_STATUS_LABELS: Record<LearnerStatus, string> = {
  LEAD: "Enquiry",
  REGISTERED: "Registered",
  ACTIVE: "In training",
  ON_HOLD: "On hold",
  COMPLETED: "Completed",
  WITHDRAWN: "Withdrawn",
};

export const LEARNER_STATUS_STYLES: Record<LearnerStatus, string> = {
  LEAD: "bg-muted text-muted-foreground",
  REGISTERED: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200",
  ACTIVE: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  ON_HOLD: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  COMPLETED: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200",
  WITHDRAWN: "bg-muted text-muted-foreground line-through",
};

export function normalizeNic(value: string): string {
  return value.replace(/\s+/g, "").toUpperCase();
}

/**
 * Date of birth (YYYY-MM-DD) encoded in a Sri Lankan NIC, or null.
 * Same rule as the API: February always counts 29 days; women have +500.
 */
export function nicBirthDate(value: string): string | null {
  const nic = normalizeNic(value);
  let year: number;
  let day: number;
  if (/^\d{9}[VX]$/.test(nic)) {
    year = 1900 + Number(nic.slice(0, 2));
    day = Number(nic.slice(2, 5));
  } else if (/^\d{12}$/.test(nic)) {
    year = Number(nic.slice(0, 4));
    day = Number(nic.slice(4, 7));
  } else {
    return null;
  }
  if (day > 500) day -= 500;
  if (day < 1 || day > 366) return null;
  const date = new Date(Date.UTC(2000, 0, day));
  const month = date.getUTCMonth() + 1;
  const dom = date.getUTCDate();
  const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  if (month === 2 && dom === 29 && !isLeap) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(dom).padStart(2, "0")}`;
}

/** Whole years between a YYYY-MM-DD date of birth and today. */
export function ageOn(dateOfBirth: string, today = new Date()): number | null {
  const [y, m, d] = dateOfBirth.split("-").map(Number);
  if (!y || !m || !d) return null;
  let age = today.getFullYear() - y;
  if (today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d)) age--;
  return age;
}

/** "2009-11-05" → "2009/11/05", the way the paper form writes dates. */
export function formatFormDate(value: string | null | undefined): string {
  return value ? value.replaceAll("-", "/") : "—";
}
