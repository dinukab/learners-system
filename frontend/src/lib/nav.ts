import {
  CalendarDays,
  Car,
  MonitorPlay,
  ClipboardCheck,
  FileCheck2,
  BarChart3,
  GraduationCap,
  IdCard,
  LayoutDashboard,
  ScrollText,
  Wallet,
  Settings,
  ShieldCheck,
  UserCog,
  Users,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Shown only to users with this permission; omit for everyone. */
  permission?: string;
  /** Shown only to users with an instructor profile. */
  instructorOnly?: boolean;
}

export interface NavSection {
  title?: string;
  items: NavItem[];
}

/**
 * Staff navigation. Later phases add Bookings, Vehicles, Courses,
 * Payments, Exams and Reports here.
 */
export const STAFF_NAV: NavSection[] = [
  {
    items: [{ href: "/dashboard", label: "Overview", icon: LayoutDashboard, permission: "dashboard.read" }],
  },
  {
    title: "School",
    items: [
      { href: "/dashboard/learners", label: "Learners", icon: GraduationCap, permission: "learner.read" },
      { href: "/dashboard/bookings", label: "Lesson calendar", icon: CalendarDays, permission: "booking.read" },
      { href: "/dashboard/my-lessons", label: "My lessons", icon: ClipboardCheck, instructorOnly: true },
      { href: "/dashboard/instructors", label: "Instructors", icon: IdCard, permission: "instructor.read" },
      { href: "/dashboard/vehicles", label: "Vehicles", icon: Car, permission: "vehicle.read" },
      { href: "/dashboard/exams", label: "Exams", icon: FileCheck2, permission: "exam.read" },
    ],
  },
  {
    title: "Finance",
    items: [{ href: "/dashboard/payments", label: "Payments", icon: Wallet, permission: "payment.read" }],
  },
  {
    title: "Insight",
    items: [{ href: "/dashboard/reports", label: "Reports", icon: BarChart3, permission: "report.read" }],
  },
  {
    title: "Learning",
    items: [{ href: "/dashboard/courses", label: "Online courses", icon: MonitorPlay, permission: "course.read" }],
  },
  {
    title: "Administration",
    items: [
      { href: "/dashboard/staff", label: "Staff & users", icon: Users, permission: "user.read" },
      { href: "/dashboard/roles", label: "Roles & permissions", icon: ShieldCheck, permission: "role.read" },
      { href: "/dashboard/audit", label: "Audit log", icon: ScrollText, permission: "audit.read" },
      { href: "/dashboard/settings", label: "School settings", icon: Settings, permission: "settings.manage" },
    ],
  },
  {
    title: "You",
    items: [{ href: "/dashboard/account", label: "My account", icon: UserCog }],
  },
];

export const ROLE_LABELS: Record<string, string> = {
  super_admin: "Super Admin",
  school_admin: "School Admin",
  receptionist: "Receptionist",
  instructor: "Instructor",
  content_manager: "Content Manager",
  accountant: "Accountant",
  learner: "Learner",
};
