"use client";

import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/page-header";
import { FormError } from "@/components/form-field";
import { ExamResultPill, ReadinessList } from "@/components/learner-exams";
import { api } from "@/lib/api";
import { formatDay, formatScore, type Exam, type LearnerExams } from "@/lib/exams";
import { useT, type Translate } from "@/lib/i18n";

function examName(e: Pick<Exam, "type" | "vehicleClass" | "attemptNo">, t: Translate) {
  const cls = e.vehicleClass ? ` · ${e.vehicleClass.code}` : "";
  return `${t(`examType.${e.type}`)}${cls}${e.attemptNo > 1 ? ` · ${t("exams.attempt", { n: e.attemptNo })}` : ""}`;
}

export default function MyExamsPage() {
  const t = useT();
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
      <PageHeader title={t("exams.title")} description={t("home.exams")} />
      <div className="grid gap-6 md:grid-cols-[1fr_18rem]">
        <div className="grid content-start gap-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t("exams.upcoming")}</CardTitle>
            </CardHeader>
            <CardContent>
              {upcoming.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("exams.none")}</p>
              ) : (
                <ul className="divide-y text-sm">
                  {upcoming.map((e) => (
                    <li key={e.id} className="py-2">
                      <span className="font-medium">{examName(e, t)}</span>
                      <span className="block text-muted-foreground">
                        {formatDay(e.examDate)}
                        {e.startTime ? ` · ${t("exams.at", { time: e.startTime })}` : ""}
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
              <CardTitle className="text-base">{t("exams.results")}</CardTitle>
            </CardHeader>
            <CardContent>
              {past.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("exams.noResults")}</p>
              ) : (
                <ul className="divide-y text-sm">
                  {past.map((e) => (
                    <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <span>
                        <span className="font-medium">{examName(e, t)}</span>
                        <span className="block text-muted-foreground">
                          {formatDay(e.examDate)}
                          {formatScore(e) ? ` · ${t("exams.score", { s: formatScore(e)! })}` : ""}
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
            <CardTitle className="text-base">{t("exams.progress")}</CardTitle>
          </CardHeader>
          <CardContent>
            <ReadinessList items={readiness} />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
