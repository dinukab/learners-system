"use client";

import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/page-header";
import { FormError } from "@/components/form-field";
import { ExamResultPill, ReadinessList } from "@/components/learner-exams";
import { api } from "@/lib/api";
import { examTitle, formatDay, formatScore, type LearnerExams } from "@/lib/exams";

export default function MyExamsPage() {
  const data = useQuery({
    queryKey: ["my-exams"],
    queryFn: ({ signal }) => api<LearnerExams>("/me/exams", { signal }),
  });
  if (data.isPending) return <Skeleton className="h-60 w-full" />;
  if (data.isError) return <FormError messages={[data.error.message]} />;
  const { exams, readiness } = data.data;
  const upcoming = exams.filter((e) => e.result === "SCHEDULED").reverse();
  const past = exams.filter((e) => e.result !== "SCHEDULED");
  return (
    <>
      <PageHeader title="My exams" description="Written exam, trial and mock test dates and results." />
      <div className="grid gap-6 md:grid-cols-[1fr_18rem]">
        <div className="grid content-start gap-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Coming up</CardTitle>
            </CardHeader>
            <CardContent>
              {upcoming.length === 0 ? (
                <p className="text-sm text-muted-foreground">No exams scheduled.</p>
              ) : (
                <ul className="divide-y text-sm">
                  {upcoming.map((e) => (
                    <li key={e.id} className="py-2">
                      <span className="font-medium">{examTitle(e)}</span>
                      <span className="block text-muted-foreground">
                        {formatDay(e.examDate)}
                        {e.startTime ? ` at ${e.startTime}` : ""}
                        {e.venue ? ` · ${e.venue}` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Results</CardTitle>
            </CardHeader>
            <CardContent>
              {past.length === 0 ? (
                <p className="text-sm text-muted-foreground">No results yet.</p>
              ) : (
                <ul className="divide-y text-sm">
                  {past.map((e) => (
                    <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span>
                        <span className="font-medium">{examTitle(e)}</span>
                        <span className="block text-muted-foreground">
                          {formatDay(e.examDate)}
                          {formatScore(e) ? ` · score ${formatScore(e)}` : ""}
                        </span>
                      </span>
                      <ExamResultPill result={e.result} />
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
        <Card className="content-start">
          <CardHeader>
            <CardTitle className="text-base">Your progress</CardTitle>
          </CardHeader>
          <CardContent>
            <ReadinessList items={readiness} />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
