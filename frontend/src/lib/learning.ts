export type CourseStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";
export type CourseAudience = "ALL" | "VEHICLE_CLASSES";

export interface CourseSummary {
  id: string;
  title: string;
  description: string | null;
  status: CourseStatus;
  audience: CourseAudience;
  sortOrder: number;
  vehicleClasses: { code: string; name: string }[];
  lessonCount: number;
  totalSeconds: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CourseLesson {
  id: string;
  title: string;
  description: string | null;
  youtubeVideoId: string;
  durationSeconds: number;
  sortOrder: number;
  isRequired: boolean;
}

export interface Course extends CourseSummary {
  lessons: CourseLesson[];
}

export interface LessonProgress {
  positionSeconds: number;
  watchedSeconds: number;
  completedAt: string | null;
}

/** A course as a learner sees it, with their progress. */
export interface StudyCourse {
  id: string;
  title: string;
  description: string | null;
  audience: CourseAudience;
  vehicleClasses: { code: string; name: string }[];
  lessonCount: number;
  totalSeconds: number;
  publishedAt: string | null;
  updatedAt: string;
  completedLessons: number;
  countedLessons: number;
  percent: number;
  completed: boolean;
  nextLessonId: string | null;
  lastActivityAt: string | null;
}

export interface StudyCourseDetail extends StudyCourse {
  lessons: (CourseLesson & { progress: LessonProgress })[];
}

export interface ProgressResult {
  lessonId: string;
  positionSeconds: number;
  watchedSeconds: number;
  durationSeconds: number;
  completedAt: string | null;
  justCompleted: boolean;
  accepted: boolean;
}

export interface CourseProgress {
  course: { id: string; title: string; status: CourseStatus; countedLessons: number };
  learners: {
    learnerId: string;
    registrationNo: string;
    nameWithInitials: string;
    hasPortalAccount: boolean;
    completedLessons: number;
    countedLessons: number;
    percent: number;
    completed: boolean;
    started: boolean;
    lastActivityAt: string | null;
  }[];
}

export interface LearnerLearning {
  hasPortalAccount: boolean;
  canStudy: boolean;
  courses: StudyCourse[];
}

export const COURSE_STATUS_LABELS: Record<CourseStatus, string> = {
  DRAFT: "Draft",
  PUBLISHED: "Published",
  ARCHIVED: "Archived",
};

export const COURSE_STATUS_STYLES: Record<CourseStatus, string> = {
  DRAFT: "bg-muted text-muted-foreground",
  PUBLISHED: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  ARCHIVED: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
};

/** Must match the server's rule: 90 % watched completes a lesson. */
export const COMPLETION_PERCENT = 90;

/** 75 → "1:15", 3725 → "1:02:05". */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/** 3725 → "1 h 2 min", 300 → "5 min". */
export function formatLength(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${Math.max(minutes, seconds > 0 ? 1 : 0)} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** "1:15" / "1:02:05" / "75" → seconds, or null. */
export function parseDuration(value: string): number | null {
  const parts = value.trim().split(":");
  if (parts.length > 3 || parts.some((p) => !/^\d+$/.test(p))) return null;
  const total = parts.map(Number).reduce((sum, n) => sum * 60 + n, 0);
  return total > 0 ? total : null;
}

const ID = /^[A-Za-z0-9_-]{11}$/;

/** Same rules as the server: the 11-character id from a YouTube link. */
export function parseYouTubeId(input: string): string | null {
  const value = input.trim();
  if (ID.test(value)) return value;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^(www\.|m\.|music\.)/, "");
  let candidate: string | null = null;
  if (host === "youtu.be") candidate = url.pathname.split("/")[1] ?? null;
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    if (url.pathname === "/watch") candidate = url.searchParams.get("v");
    else {
      const [, kind, id] = url.pathname.split("/");
      if (kind && ["embed", "shorts", "live", "v"].includes(kind)) candidate = id ?? null;
    }
  }
  return candidate && ID.test(candidate) ? candidate : null;
}

export const youtubeThumbnail = (id: string) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
export const youtubeWatchUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;
