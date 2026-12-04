"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, CheckCircle2, ChevronRight, Circle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { FormError } from "@/components/form-field";
import { ProgressBar } from "@/components/progress-bar";
import { YouTubePlayer, type ProgressReport } from "@/components/youtube-player";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import {
  COMPLETION_PERCENT,
  formatDuration,
  formatLength,
  type ProgressResult,
  type StudyCourseDetail,
} from "@/lib/learning";

export default function StudyCoursePage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const course = useQuery({
    queryKey: ["my-course", id],
    queryFn: ({ signal }) => api<StudyCourseDetail>(`/me/courses/${id}`, { signal }),
  });

  if (course.isPending) return <Skeleton className="aspect-video w-full" />;
  if (course.isError) {
    return (
      <>
        <BackLink />
        <FormError messages={[course.error.message]} />
      </>
    );
  }
  const c = course.data;
  const currentId = selectedId ?? c.nextLessonId;
  const index = c.lessons.findIndex((l) => l.id === currentId);
  const lesson = c.lessons[index];
  const next = c.lessons[index + 1];

  const report = async ({ positionSeconds, ranges }: ProgressReport) => {
    const result = await api<ProgressResult>(`/me/lessons/${lesson.id}/progress`, {
      method: "POST",
      body: { positionSeconds, ranges },
    });
    queryClient.setQueryData<StudyCourseDetail>(["my-course", id], (old) => {
      if (!old) return old;
      const lessons = old.lessons.map((l) =>
        l.id === result.lessonId
          ? {
              ...l,
              progress: {
                positionSeconds: result.positionSeconds,
                watchedSeconds: result.watchedSeconds,
                completedAt: result.completedAt,
              },
            }
          : l,
      );
      const counted = lessons.filter((l) => l.isRequired).length ? lessons.filter((l) => l.isRequired) : lessons;
      const done = counted.filter((l) => l.progress.completedAt).length;
      return {
        ...old,
        lessons,
        completedLessons: done,
        percent: counted.length ? Math.round((done / counted.length) * 100) : 0,
        completed: counted.length > 0 && done === counted.length,
      };
    });
    if (result.justCompleted) {
      toast.success(`“${lesson.title}” finished`);
      queryClient.invalidateQueries({ queryKey: ["my-courses"] });
    }
    return result.accepted;
  };

  // Resume where they stopped, unless that was the very end.
  const resumeAt =
    lesson && lesson.progress.positionSeconds < lesson.durationSeconds - 10 ? lesson.progress.positionSeconds : 0;

  return (
    <>
      <BackLink />
      <div className="mb-4">
        <h1 className="text-xl font-semibold tracking-tight">{c.title}</h1>
        <div className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
          <ProgressBar percent={c.percent} label="Course progress" />
          <span>
            {c.completedLessons} of {c.countedLessons} finished{c.completed ? " 🎉" : ""}
          </span>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <section aria-label="Video" className="min-w-0">
          {lesson ? (
            <>
              <YouTubePlayer
                key={lesson.id}
                videoId={lesson.youtubeVideoId}
                title={lesson.title}
                startSeconds={resumeAt}
                onProgress={report}
              />
              <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-medium">
                    {index + 1}. {lesson.title}
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    {lesson.progress.completedAt
                      ? "Finished"
                      : `Watched ${Math.min(100, Math.floor((lesson.progress.watchedSeconds / lesson.durationSeconds) * 100))} % · finish by watching ${COMPLETION_PERCENT} %`}
                  </p>
                </div>
                {next ? (
                  <Button variant="outline" onClick={() => setSelectedId(next.id)}>
                    Next video <ChevronRight />
                  </Button>
                ) : null}
              </div>
              {lesson.description ? <p className="mt-3 text-sm whitespace-pre-wrap">{lesson.description}</p> : null}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">This course has no videos yet.</p>
          )}
        </section>

        <nav aria-label="Videos in this course">
          <p className="mb-2 text-sm text-muted-foreground">
            {c.lessonCount} videos · {formatLength(c.totalSeconds)}
          </p>
          <ol className="grid gap-1">
            {c.lessons.map((l, i) => {
              const done = !!l.progress.completedAt;
              const watched = Math.min(100, Math.floor((l.progress.watchedSeconds / l.durationSeconds) * 100));
              return (
                <li key={l.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(l.id)}
                    aria-current={l.id === currentId ? "true" : undefined}
                    className={cn(
                      "flex w-full items-start gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                      l.id === currentId && "bg-accent",
                    )}
                  >
                    {done ? (
                      <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-label="Finished" />
                    ) : (
                      <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">
                        {i + 1}. {l.title}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {formatDuration(l.durationSeconds)}
                        {!done && watched > 0 ? ` · ${watched} % watched` : ""}
                        {!l.isRequired ? " · optional" : ""}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
      </div>
    </>
  );
}

function BackLink() {
  return (
    <Link href="/portal/courses" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
      <ArrowLeft className="size-4" aria-hidden /> My courses
    </Link>
  );
}
