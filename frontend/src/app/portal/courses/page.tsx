"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, PlayCircle } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/page-header";
import { FormError } from "@/components/form-field";
import { ProgressBar } from "@/components/progress-bar";
import { api } from "@/lib/api";
import { formatLength, type StudyCourse } from "@/lib/learning";

export default function MyCoursesPage() {
  const courses = useQuery({
    queryKey: ["my-courses"],
    queryFn: ({ signal }) => api<StudyCourse[]>("/me/courses", { signal }),
  });
  return (
    <>
      <PageHeader title="My courses" description="Theory lessons to watch at your own pace." />
      {courses.isPending ? (
        <Skeleton className="h-40 w-full" />
      ) : courses.isError ? (
        <FormError messages={[courses.error.message]} />
      ) : courses.data.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          No courses for you yet. The school will add them soon.
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {courses.data.map((c) => (
            <li key={c.id}>
              <Link
                href={`/portal/courses/${c.id}`}
                className="block h-full rounded-xl border p-4 transition-colors hover:bg-muted/30 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <h2 className="flex items-start justify-between gap-2 font-medium">
                  {c.title}
                  {c.completed ? <CheckCircle2 className="size-5 shrink-0 text-emerald-600" aria-label="Finished" /> : null}
                </h2>
                {c.description ? <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{c.description}</p> : null}
                <p className="mt-3 inline-flex items-center gap-1 text-sm text-muted-foreground">
                  <PlayCircle className="size-3.5" aria-hidden />
                  {c.lessonCount} {c.lessonCount === 1 ? "video" : "videos"} · {formatLength(c.totalSeconds)}
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <ProgressBar percent={c.percent} label={`${c.title} progress`} className="max-w-none flex-1" />
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {c.completedLessons}/{c.countedLessons}
                  </span>
                </div>
                <p className="mt-2 text-sm font-medium text-primary">
                  {c.completed ? "Watch again" : c.lastActivityAt ? "Continue" : "Start"}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
