/**
 * Permission catalogue and the default role → permission matrix.
 * The seed script writes both to the database; admins can then change a
 * role's permissions (except Super Admin, which always has everything).
 * Keys for later phases are defined now so roles don't need re-seeding.
 */
export const PERMISSIONS = {
  // Users, roles, settings, audit (Phase 1)
  'user.read': ['Users', 'View staff and user accounts'],
  'user.manage': ['Users', 'Invite, edit, suspend and deactivate accounts; revoke sessions'],
  'role.read': ['Users', 'View roles and permissions'],
  'role.manage': ['Users', 'Create roles, change role permissions and assign roles'],
  'audit.read': ['Users', 'View the audit log'],
  'settings.manage': ['Settings', 'Change school settings'],
  'dashboard.read': ['Dashboard', 'View the staff dashboard'],

  // Learners & packages (Phase 2)
  'learner.read': ['Learners', 'View learner profiles'],
  'learner.create': ['Learners', 'Register learners'],
  'learner.update': ['Learners', 'Edit learner details'],
  'learner.deactivate': ['Learners', 'Deactivate learner records'],
  'learner.read_sensitive': ['Learners', 'View NIC/passport and permit details'],
  'learner.documents': ['Learners', 'Upload and verify learner documents'],
  'package.read': ['Packages', 'View training packages'],
  'package.manage': ['Packages', 'Create and edit packages; change a learner’s package'],

  // Scheduling (Phase 3)
  'instructor.read': ['Scheduling', 'View instructors'],
  'instructor.manage': ['Scheduling', 'Manage instructors, working hours and leave'],
  'vehicle.read': ['Scheduling', 'View vehicles'],
  'vehicle.manage': ['Scheduling', 'Manage vehicles and maintenance'],
  'booking.read': ['Scheduling', 'View bookings and calendars'],
  'booking.manage': ['Scheduling', 'Create, reschedule and cancel bookings'],
  'attendance.record': ['Scheduling', 'Record attendance and feedback for own lessons'],
  'attendance.record_any': ['Scheduling', 'Record attendance and feedback for any lesson'],

  // LMS (Phase 4)
  'course.read': ['Learning', 'View courses and content'],
  'course.manage': ['Learning', 'Create and edit courses, lessons and materials'],
  'course.publish': ['Learning', 'Publish and unpublish courses; assign them to learners'],
  'learning.progress.read': ['Learning', 'View learners’ learning progress'],

  // Finance & exams (Phase 5)
  'payment.read': ['Finance', 'View charges, payments and balances'],
  'payment.create': ['Finance', 'Record charges and payments; issue receipts'],
  'payment.refund': ['Finance', 'Refund, reverse or void payments'],
  'exam.read': ['Exams', 'View examinations'],
  'exam.manage': ['Exams', 'Schedule exams and record results'],

  // Reports (Phase 6)
  'report.read': ['Reports', 'View operational reports'],
  'report.finance': ['Reports', 'View financial reports'],

  // Learner portal
  'portal.access': ['Portal', 'Use the learner portal'],
} as const satisfies Record<string, readonly [group: string, description: string]>;

export type PermissionKey = keyof typeof PERMISSIONS;
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as PermissionKey[];

export const ROLE_KEYS = {
  SUPER_ADMIN: 'super_admin',
  SCHOOL_ADMIN: 'school_admin',
  RECEPTIONIST: 'receptionist',
  INSTRUCTOR: 'instructor',
  CONTENT_MANAGER: 'content_manager',
  ACCOUNTANT: 'accountant',
  LEARNER: 'learner',
} as const;

export interface SystemRoleDefinition {
  key: string;
  name: string;
  description: string;
  permissions: PermissionKey[];
}

const staffBasics: PermissionKey[] = ['dashboard.read'];

export const SYSTEM_ROLES: SystemRoleDefinition[] = [
  {
    key: ROLE_KEYS.SUPER_ADMIN,
    name: 'Super Admin',
    description: 'Full system configuration, all school data and audit access.',
    permissions: ALL_PERMISSIONS.filter((p) => p !== 'portal.access'),
  },
  {
    key: ROLE_KEYS.SCHOOL_ADMIN,
    name: 'School Admin / Owner',
    description: 'Manages learners, staff, vehicles, courses, bookings, payments, reports and settings.',
    permissions: ALL_PERMISSIONS.filter((p) => p !== 'portal.access'),
  },
  {
    key: ROLE_KEYS.RECEPTIONIST,
    name: 'Receptionist',
    description: 'Registers learners, creates bookings and views schedules.',
    permissions: [
      ...staffBasics,
      'learner.read',
      'learner.create',
      'learner.update',
      'learner.documents',
      'package.read',
      'instructor.read',
      'vehicle.read',
      'booking.read',
      'booking.manage',
      'course.read',
      'exam.read',
      'payment.read',
    ],
  },
  {
    key: ROLE_KEYS.INSTRUCTOR,
    name: 'Instructor',
    description: 'Views assigned learners and lessons, marks attendance and records progress.',
    permissions: [
      ...staffBasics,
      'learner.read',
      'instructor.read',
      'vehicle.read',
      'booking.read',
      'attendance.record',
      'exam.read',
    ],
  },
  {
    key: ROLE_KEYS.CONTENT_MANAGER,
    name: 'Content Manager',
    description: 'Creates courses, uploads PDFs and videos, publishes content and views learning progress.',
    permissions: [
      ...staffBasics,
      'learner.read',
      'course.read',
      'course.manage',
      'course.publish',
      'learning.progress.read',
    ],
  },
  {
    key: ROLE_KEYS.ACCOUNTANT,
    name: 'Accountant',
    description: 'Records and reconciles payments, issues receipts and views financial reports.',
    permissions: [
      ...staffBasics,
      'learner.read',
      'package.read',
      'payment.read',
      'payment.create',
      'payment.refund',
      'report.read',
      'report.finance',
    ],
  },
  {
    key: ROLE_KEYS.LEARNER,
    name: 'Learner',
    description: 'Accesses own profile, assigned courses, schedule, progress, payments and results.',
    permissions: ['portal.access'],
  },
];

export function isPermissionKey(value: string): value is PermissionKey {
  return Object.prototype.hasOwnProperty.call(PERMISSIONS, value);
}
