"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/page-header";
import { PermissionGate } from "@/components/permission-gate";
import { FormError, FormField } from "@/components/form-field";
import { ExamResultPill } from "@/components/learner-exams";
import { useMe } from "@/hooks/use-me";
import { api, qs } from "@/lib/api";
import { EXAM_TYPE_LABELS, examTitle, formatDay, formatScore, type ExamListItem, type ExamType } from "@/lib/exams";
import { addDays, todayIn } from "@/lib/scheduling";
import { cn } from "@/lib/utils";

export default function ExamsPage() {
  return (
    <PermissionGate permission="exam.read">
      <ExamList />
    </PermissionGate>
  );
}

function ExamList() {
  const { data: me } = useMe();
  const today = todayIn(me?.school.timezone ?? "Asia/Colombo");
  const [from, setFrom] = useState(() => addDays(today, -30));
  const [to, setTo] = useState(() => addDays(today, 90));
  const [type, setType] = useState<ExamType | "">("");
  const valid = !!from && !!to && from <= to;
  const exams = useQuery({
    queryKey: ["exams", from, to, type],
    queryFn: ({ signal }) => api<ExamListItem[]>(`/exams${qs({ from, to, type })}`, { signal }),
    enabled: valid,
  });
  const resultNeeded = exams.data?.filter((e) => e.result === "SCHEDULED" && e.examDate < today).length ?? 0;

  return (
    <>
      <PageHeader
        title="Exams"
        description="Written exams, trials and mock tests for all learners. Add exams and results from a learner’s page."
      />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <FormField label="From" name="from" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="w-40" />
        <FormField label="To" name="to" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="w-40" />
        <div className="grid gap-1.5">
          <label htmlFor="exam-type" className="text-sm font-medium">
            Exam
          </label>
          <select
            id="exam-type"
            value={type}
            onChange={(e) => setType(e.target.value as ExamType | "")}
            className="h-9 rounded-md border bg-background px-2 text-sm"
          >
            <option value="">All exams</option>
            {(Object.keys(EXAM_TYPE_LABELS) as ExamType[]).map((t) => (
              <option key={t} value={t}>
                {EXAM_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </div>
      </div>
      {resultNeeded ? (
        <p className="mb-4 rounded-md bg-amber-100 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          {resultNeeded} past {resultNeeded === 1 ? "exam needs its" : "exams need their"} result recorded.
        </p>
      ) : null}
      {exams.isError ? (
        <FormError messages={[exams.error.message]} />
      ) : exams.isPending ? (
        <Skeleton className="h-40 w-full" />
      ) : exams.data.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">No exams in these dates.</p>
      ) : (
        <div className="rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Learner</TableHead>
                <TableHead className="hidden md:table-cell">Exam</TableHead>
                <TableHead>Result</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {exams.data.map((e) => {
                const overdue = e.result === "SCHEDULED" && e.examDate < today;
                return (
                  <TableRow key={e.id}>
                    <TableCell className="whitespace-nowrap">
                      {formatDay(e.examDate)}
                      {e.startTime ? <span className="block text-xs text-muted-foreground">{e.startTime}</span> : null}
                    </TableCell>
                    <TableCell>
                      <Link href={`/dashboard/learners/${e.learner.id}`} className="font-medium underline-offset-4 hover:underline">
                        {e.learner.nameWithInitials}
                      </Link>
                      <span className="block font-mono text-xs text-muted-foreground">{e.learner.registrationNo}</span>
                      <span className="block text-xs text-muted-foreground md:hidden">{examTitle(e)}</span>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      {examTitle(e)}
                      {e.venue ? <span className="block text-xs text-muted-foreground">{e.venue}</span> : null}
                    </TableCell>
                    <TableCell>
                      <ExamResultPill result={e.result} />
                      {formatScore(e) ? <span className="block text-xs text-muted-foreground">{formatScore(e)}</span> : null}
                      {overdue ? <span className={cn("block text-xs text-amber-700 dark:text-amber-300")}>Result needed</span> : null}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
