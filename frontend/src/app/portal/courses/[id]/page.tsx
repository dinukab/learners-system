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
import { useT, type Translate } from "@/lib/i18n";

export default function StudyCoursePage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const t = useT();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const course = useQuery({
    queryKey: ["my-course", id],
    queryFn: ({ signal }) => api<StudyCourseDetail>(`/me/courses/${id}`, { signal }),
  });

  if (course.isPending) return <Skeleton className="aspect-video w-full" />;
  if (course.isError) {
    return (
      <>
        <BackLink t={t} />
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
      toast.success(t("course.lessonDone", { title: lesson.title }));
      queryClient.invalidateQueries({ queryKey: ["my-courses"] });
    }
    return result.accepted;
  };

  // Resume where they stopped, unless that was the very end.
  const resumeAt =
    lesson && lesson.progress.positionSeconds < lesson.durationSeconds - 10 ? lesson.progress.positionSeconds : 0;

  return (
    <>
      <BackLink t={t} />
      <div className="mb-4">
        <h1 className="text-xl font-semibold tracking-tight">{c.title}</h1>
        <div className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
          <ProgressBar percent={c.percent} label={t("course.progress")} />
          <span>
            {t("course.done", { done: c.completedLessons, total: c.countedLessons })}
            {c.completed ? " 🎉" : ""}
          </span>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <section aria-label={t("course.video")} className="-mx-3 min-w-0 sm:mx-0">
          {lesson ? (
            <>
              <YouTubePlayer
                key={lesson.id}
                videoId={lesson.youtubeVideoId}
                title={lesson.title}
                startSeconds={resumeAt}
                onProgress={report}
              />
              <div className="mt-3 flex flex-wrap items-start justify-between gap-3 px-3 sm:px-0">
                <div className="min-w-0">
                  <h2 className="font-medium">
                    {index + 1}. {lesson.title}
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    {lesson.progress.completedAt
                      ? t("courses.finished")
                      : t("course.watched", {
                          p: Math.min(100, Math.floor((lesson.progress.watchedSeconds / lesson.durationSeconds) * 100)),
                          need: COMPLETION_PERCENT,
                        })}
                  </p>
                </div>
                {next ? (
                  <Button variant="outline" className="w-full sm:w-auto" onClick={() => setSelectedId(next.id)}>
                    {t("course.next")} <ChevronRight />
                  </Button>
                ) : null}
              </div>
              {lesson.description ? <p className="mt-3 px-3 text-sm whitespace-pre-wrap sm:px-0">{lesson.description}</p> : null}
            </>
          ) : (
            <p className="px-3 text-sm text-muted-foreground sm:px-0">{t("course.noVideos")}</p>
          )}
        </section>

        <nav aria-label={t("course.videoList")}>
          <p className="mb-2 text-sm text-muted-foreground">
            {t(c.lessonCount === 1 ? "courses.videos.one" : "courses.videos.other", { n: c.lessonCount })} · {formatLength(c.totalSeconds)}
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
                      "flex min-h-12 w-full items-start gap-2 rounded-lg px-2 py-2.5 text-left text-sm hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                      l.id === currentId && "bg-accent",
                    )}
                  >
                    {done ? (
                      <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-label={t("courses.finished")} />
                    ) : (
                      <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">
                        {i + 1}. {l.title}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {formatDuration(l.durationSeconds)}
                        {!done && watched > 0 ? ` · ${t("course.watchedShort", { p: watched })}` : ""}
                        {!l.isRequired ? ` · ${t("course.optional")}` : ""}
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

function BackLink({ t }: { t: Translate }) {
  return (
    <Link href="/portal/courses" className="mb-3 inline-flex min-h-10 items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
      <ArrowLeft className="size-4" aria-hidden /> {t("nav.courses")}
    </Link>
  );
}
