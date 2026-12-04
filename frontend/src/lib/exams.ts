export type ExamType = "WRITTEN" | "PRACTICAL" | "MOCK";
export type ExamResult = "SCHEDULED" | "PASSED" | "FAILED" | "ABSENT";

export interface Exam {
  id: string;
  type: ExamType;
  vehicleClass: { code: string; name: string } | null;
  examDate: string;
  startTime: string | null;
  venue: string | null;
  attemptNo: number;
  result: ExamResult;
  score: number | null;
  scoreOutOf: number | null;
  notes: string | null;
  resultRecordedAt: string | null;
  createdAt: string;
}

export interface ReadinessItem {
  key: "written" | "lessons" | "courses" | "mock" | "practical";
  label: string;
  done: boolean;
  detail: string;
}

export interface LearnerExams {
  exams: Exam[];
  readiness: ReadinessItem[];
}

export type ExamListItem = Exam & { learner: { id: string; registrationNo: string; nameWithInitials: string } };

export const EXAM_TYPE_LABELS: Record<ExamType, string> = {
  WRITTEN: "Written exam (DMT)",
  PRACTICAL: "Trial (DMT)",
  MOCK: "School mock test",
};

export const EXAM_RESULT_LABELS: Record<ExamResult, string> = {
  SCHEDULED: "Scheduled",
  PASSED: "Passed",
  FAILED: "Failed",
  ABSENT: "Absent",
};

export const EXAM_RESULT_STYLES: Record<ExamResult, string> = {
  SCHEDULED: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300",
  PASSED: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  FAILED: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  ABSENT: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
};

export function examTitle(e: Pick<Exam, "type" | "vehicleClass" | "attemptNo">): string {
  const cls = e.vehicleClass ? ` · ${e.vehicleClass.code}` : "";
  return `${EXAM_TYPE_LABELS[e.type]}${cls}${e.attemptNo > 1 ? ` · attempt ${e.attemptNo}` : ""}`;
}

/** "2026-11-28" → "28/11/2026". */
export const formatDay = (date: string) => date.split("-").reverse().join("/");

export function formatScore(e: Pick<Exam, "score" | "scoreOutOf">): string | null {
  if (e.score == null) return null;
  return e.scoreOutOf ? `${e.score}/${e.scoreOutOf}` : String(e.score);
}
