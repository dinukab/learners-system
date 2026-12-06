export type UserStatus = "INVITED" | "ACTIVE" | "SUSPENDED" | "DEACTIVATED";

export interface Me {
  user: {
    id: string;
    /** Null for a learner who signs in with a WhatsApp portal link. */
    email: string | null;
    firstName: string;
    lastName: string;
    phone: string | null;
    roles: string[];
    permissions: string[];
    isSuperAdmin: boolean;
    lastLoginAt: string | null;
  };
  school: {
    id: string;
    name: string;
    phone: string | null;
    timezone: string;
    currency: string;
    lessonMinutes: number;
    /** Minutes from midnight, school time. */
    openMinute: number;
    closeMinute: number;
    /** 0 = Sunday … 6 = Saturday. */
    openDays: number[];
  };
  /** Set when the signed-in user is an instructor. */
  instructorId: string | null;
}

export interface UserSummary {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  status: UserStatus;
  roles: { key: string; name: string }[];
  lastLoginAt: string | null;
  createdAt: string;
  invitation: { sentAt: string; expiresAt: string; expired: boolean } | null;
}

export interface Role {
  id: string;
  key: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  permissions: string[];
  userCount: number;
}

export interface Permission {
  key: string;
  group: string;
  description: string;
}

export interface AuditLogEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  before: unknown;
  after: unknown;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
  actor: { id: string; firstName: string; lastName: string; email: string } | null;
}

export interface SessionInfo {
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
  metadata: { userAgent?: string; ip?: string } | null;
}

export interface School {
  id: string;
  name: string;
  code: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  timezone: string;
  currency: string;
  lessonMinutes: number;
  openMinute: number;
  closeMinute: number;
  openDays: number[];
  lessonReminderHours: number;
  examReminderDays: number;
  expiryAlertDays: number;
  balanceReminders: boolean;
}

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}
