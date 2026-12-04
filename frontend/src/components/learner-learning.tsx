"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ProgressBar } from "@/components/progress-bar";
import { useCan, useMe } from "@/hooks/use-me";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import type { LearnerLearning as LearnerLearningData } from "@/lib/learning";

/** A learner's online course progress (staff view). */
export function LearnerLearning({ learnerId }: { learnerId: string }) {
  const can = useCan();
  const { data: me } = useMe();
  const allowed = can("learning.progress.read");
  const data = useQuery({
    queryKey: ["learner-learning", learnerId],
    queryFn: ({ signal }) => api<LearnerLearningData>(`/learners/${learnerId}/learning`, { signal }),
    enabled: allowed,
  });
  if (!allowed) return null;
  const d = data.data;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Online learning</CardTitle>
        <CardDescription>
          {!d
            ? "Theory videos in the learner portal."
            : !d.hasPortalAccount
              ? "No portal account yet, so the learner can’t watch videos. Send a portal invitation to give access."
              : !d.canStudy
                ? "The learner’s status doesn’t allow online learning."
                : `${d.courses.filter((c) => c.completed).length} of ${d.courses.length} courses finished`}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {data.isPending ? (
          <Skeleton className="h-16 w-full" />
        ) : !d || d.courses.length === 0 ? (
          <p className="text-sm text-muted-foreground">No published courses for this learner’s classes.</p>
        ) : (
          <ul className="grid gap-3">
            {d.courses.map((c) => (
              <li key={c.id} className="grid gap-1 text-sm sm:grid-cols-[1fr_12rem] sm:items-center">
                <span>
                  {can("course.read") ? (
                    <Link href={`/dashboard/courses/${c.id}`} className="font-medium underline-offset-4 hover:underline">
                      {c.title}
                    </Link>
                  ) : (
                    <span className="font-medium">{c.title}</span>
                  )}
                  <span className="block text-xs text-muted-foreground">
                    {c.completedLessons}/{c.countedLessons} videos
                    {c.lastActivityAt ? ` · last watched ${formatDateTime(c.lastActivityAt, me?.school.timezone)}` : " · not started"}
                  </span>
                </span>
                <ProgressBar percent={c.percent} label={`${c.title} progress`} />
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
