"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarPlus, CheckCircle2, Circle, ClipboardCheck, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FormError, FormField } from "@/components/form-field";
import { useCan, useMe } from "@/hooks/use-me";
import { api, ApiError } from "@/lib/api";
import {
  EXAM_RESULT_LABELS,
  EXAM_RESULT_STYLES,
  EXAM_TYPE_LABELS,
  examTitle,
  formatDay,
  formatScore,
  type Exam,
  type ExamResult,
  type ExamType,
  type LearnerExams as LearnerExamsData,
  type ReadinessItem,
} from "@/lib/exams";
import type { Learner } from "@/lib/learners";
import { todayIn } from "@/lib/scheduling";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";

export function ExamResultPill({ result }: { result: ExamResult }) {
  const t = useT();
  return (
    <span className={cn("inline-flex rounded-full px-2 py-0.5 text-xs font-medium", EXAM_RESULT_STYLES[result])}>
      {t(`examResult.${result}`)}
    </span>
  );
}

export function ReadinessList({ items }: { items: ReadinessItem[] }) {
  const t = useT();
  return (
    <ul className="grid gap-1.5 text-sm">
      {items.map((r) => (
        <li key={r.key} className="flex items-start gap-2">
          {r.done ? (
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-label={t("ready.done")} />
          ) : (
            <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-label={t("ready.notYet")} />
          )}
          <span>
            {t(`ready.${r.key}`)}
            <span className="block text-xs text-muted-foreground">{r.detail}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

type DialogState = { kind: "schedule" } | { kind: "edit"; exam: Exam } | { kind: "result"; exam: Exam } | { kind: "delete"; exam: Exam } | null;

/** Exams and readiness for one learner (staff view). */
export function LearnerExams({ learner }: { learner: Learner }) {
  const can = useCan();
  const queryClient = useQueryClient();
  const allowed = can("exam.read");
  const manage = can("exam.manage");
  const [dialog, setDialog] = useState<DialogState>(null);
  const [suggestComplete, setSuggestComplete] = useState(false);
  const data = useQuery({
    queryKey: ["learner-exams", learner.id],
    queryFn: ({ signal }) => api<LearnerExamsData>(`/learners/${learner.id}/exams`, { signal }),
    enabled: allowed,
  });
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["learner-exams", learner.id] });
    queryClient.invalidateQueries({ queryKey: ["exams"] });
    queryClient.invalidateQueries({ queryKey: ["learner-timeline", learner.id] });
  };
  const remove = useMutation({
    mutationFn: (id: string) => api(`/exams/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      refresh();
      setDialog(null);
      toast.success("Exam removed");
    },
    onError: (e) => toast.error(e.message),
  });
  const complete = useMutation({
    mutationFn: () =>
      api(`/learners/${learner.id}/status`, { method: "POST", body: { status: "COMPLETED", reason: "Passed the trial" } }),
    onSuccess: () => {
      setSuggestComplete(false);
      queryClient.invalidateQueries({ queryKey: ["learner", learner.id] });
      queryClient.invalidateQueries({ queryKey: ["learners"] });
      queryClient.invalidateQueries({ queryKey: ["learner-timeline", learner.id] });
      toast.success("Marked as completed");
    },
    onError: (e) => toast.error(e.message),
  });

  if (!allowed) return null;
  const d = data.data;

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
        <div>
          <CardTitle className="text-base">Exams</CardTitle>
          <CardDescription>DMT written exam, trial, and school mock tests.</CardDescription>
        </div>
        {manage && learner.status !== "WITHDRAWN" ? (
          <Button size="sm" onClick={() => setDialog({ kind: "schedule" })}>
            <CalendarPlus /> Add exam
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="grid gap-5">
        {data.isPending ? (
          <Skeleton className="h-24 w-full" />
        ) : data.isError || !d ? (
          <FormError messages={[data.error?.message ?? "Could not load exams."]} />
        ) : (
          <>
            <section aria-label="Readiness" className="rounded-lg border bg-muted/20 p-3">
              <h3 className="mb-2 text-sm font-medium">Readiness</h3>
              <ReadinessList items={d.readiness} />
            </section>
            {d.exams.length === 0 ? (
              <p className="text-sm text-muted-foreground">No exams yet.</p>
            ) : (
              <ul className="divide-y rounded-lg border text-sm">
                {d.exams.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                    <span className="min-w-0 flex-1">
                      <span className="font-medium">{examTitle(e)}</span>
                      <span className="block text-xs text-muted-foreground">
                        {formatDay(e.examDate)}
                        {e.startTime ? ` ${e.startTime}` : ""}
                        {e.venue ? ` · ${e.venue}` : ""}
                        {formatScore(e) ? ` · score ${formatScore(e)}` : ""}
                        {e.notes ? ` · ${e.notes}` : ""}
                      </span>
                    </span>
                    <ExamResultPill result={e.result} />
                    {manage ? (
                      <span className="flex gap-1">
                        <Button size="icon-sm" variant="ghost" aria-label="Record result" title="Record result" onClick={() => setDialog({ kind: "result", exam: e })}>
                          <ClipboardCheck />
                        </Button>
                        {e.result === "SCHEDULED" ? (
                          <>
                            <Button size="icon-sm" variant="ghost" aria-label="Change date" title="Change date or venue" onClick={() => setDialog({ kind: "edit", exam: e })}>
                              <Pencil />
                            </Button>
                            <Button size="icon-sm" variant="ghost" aria-label="Remove exam" title="Remove" onClick={() => setDialog({ kind: "delete", exam: e })}>
                              <Trash2 />
                            </Button>
                          </>
                        ) : null}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </CardContent>

      {dialog?.kind === "schedule" || dialog?.kind === "edit" ? (
        <ExamDialog
          learner={learner}
          exam={dialog.kind === "edit" ? dialog.exam : null}
          onDone={refresh}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog?.kind === "result" ? (
        <ResultDialog
          exam={dialog.exam}
          onClose={() => setDialog(null)}
          onSaved={(suggest) => {
            refresh();
            setDialog(null);
            if (suggest && can("learner.update")) setSuggestComplete(true);
          }}
        />
      ) : null}
      <ConfirmDialog
        open={dialog?.kind === "delete"}
        onOpenChange={(o) => (o ? null : setDialog(null))}
        title="Remove this exam?"
        description="Use this if the exam was added by mistake or won’t happen."
        confirmLabel="Remove"
        destructive
        pending={remove.isPending}
        onConfirm={() => dialog?.kind === "delete" && remove.mutate(dialog.exam.id)}
      />
      <ConfirmDialog
        open={suggestComplete}
        onOpenChange={setSuggestComplete}
        title="Mark the learner as completed?"
        description="They have passed the trial for every class they registered for."
        confirmLabel="Mark completed"
        pending={complete.isPending}
        onConfirm={() => complete.mutate()}
      />
    </Card>
  );
}

function ExamDialog({
  learner,
  exam,
  onDone,
  onClose,
}: {
  learner: Learner;
  exam: Exam | null;
  onDone: () => void;
  onClose: () => void;
}) {
  const [type, setType] = useState<ExamType>(exam?.type ?? "WRITTEN");
  const [vehicleClass, setVehicleClass] = useState(exam?.vehicleClass?.code ?? learner.vehicleClasses[0]?.code ?? "");
  const [examDate, setExamDate] = useState(exam?.examDate ?? "");
  const [startTime, setStartTime] = useState(exam?.startTime ?? "");
  const [venue, setVenue] = useState(exam?.venue ?? "");
  const [notes, setNotes] = useState(exam?.notes ?? "");
  const needsClass = type === "PRACTICAL";
  const save = useMutation({
    mutationFn: () =>
      exam
        ? api(`/exams/${exam.id}`, { method: "PATCH", body: { examDate, startTime: startTime || null, venue: venue || null, notes: notes || null } })
        : api(`/learners/${learner.id}/exams`, {
            method: "POST",
            body: {
              type,
              vehicleClass: needsClass ? vehicleClass : null,
              examDate,
              startTime: startTime || null,
              venue: venue || null,
              notes: notes || null,
            },
          }),
    onSuccess: () => {
      onDone();
      toast.success(exam ? "Exam updated" : "Exam added");
      onClose();
    },
  });
  return (
    <Dialog open onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{exam ? `Change ${EXAM_TYPE_LABELS[exam.type].toLowerCase()}` : "Add an exam"}</DialogTitle>
          <DialogDescription>Past exams can be added too, then record their result.</DialogDescription>
        </DialogHeader>
        <FormError messages={save.error instanceof ApiError ? save.error.messages : null} />
        <div className="grid gap-4">
          {!exam ? (
            <fieldset className="grid gap-1.5">
              <legend className="mb-1 text-sm font-medium">Exam</legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {(Object.keys(EXAM_TYPE_LABELS) as ExamType[]).map((t) => (
                  <label
                    key={t}
                    className={cn("flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm", type === t && "border-primary bg-primary/5")}
                  >
                    <input type="radio" name="exam-type" className="accent-primary" checked={type === t} onChange={() => setType(t)} />
                    {EXAM_TYPE_LABELS[t]}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}
          {!exam && needsClass ? (
            <fieldset className="grid gap-1.5">
              <legend className="mb-1 text-sm font-medium">Vehicle class</legend>
              <div className="flex flex-wrap gap-2">
                {learner.vehicleClasses.map((c) => (
                  <label
                    key={c.code}
                    className={cn("flex cursor-pointer items-center gap-2 rounded-md border px-3 py-1.5 text-sm", vehicleClass === c.code && "border-primary bg-primary/5")}
                  >
                    <input type="radio" name="exam-class" className="accent-primary" checked={vehicleClass === c.code} onChange={() => setVehicleClass(c.code)} />
                    {c.code}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Date" name="exam-date" type="date" value={examDate} onChange={(e) => setExamDate(e.target.value)} />
            <FormField label="Time (optional)" name="exam-time" type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
          </div>
          <FormField label="Venue (optional)" name="venue" value={venue} maxLength={200} onChange={(e) => setVenue(e.target.value)} placeholder="e.g. DMT Monaragala" />
          <div className="grid gap-1.5">
            <Label htmlFor="exam-notes">Notes (optional)</Label>
            <Textarea id="exam-notes" rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!examDate || (needsClass && !vehicleClass) || save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? "Saving…" : exam ? "Save" : "Add exam"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ResultDialog({ exam, onClose, onSaved }: { exam: Exam; onClose: () => void; onSaved: (suggestComplete: boolean) => void }) {
  const { data: me } = useMe();
  const today = todayIn(me?.school.timezone ?? "Asia/Colombo");
  const [result, setResult] = useState<Exclude<ExamResult, "SCHEDULED">>(exam.result === "SCHEDULED" ? "PASSED" : exam.result);
  const [score, setScore] = useState(exam.score?.toString() ?? "");
  const [outOf, setOutOf] = useState(exam.scoreOutOf?.toString() ?? (exam.type === "WRITTEN" ? "40" : ""));
  const [notes, setNotes] = useState("");
  const future = exam.examDate > today;
  const save = useMutation({
    mutationFn: () =>
      api<{ suggestComplete: boolean }>(`/exams/${exam.id}/result`, {
        method: "POST",
        body: {
          result,
          score: result !== "ABSENT" && score ? Number(score) : null,
          scoreOutOf: result !== "ABSENT" && score && outOf ? Number(outOf) : null,
          notes: notes || null,
        },
      }),
    onSuccess: (r) => {
      toast.success("Result saved");
      onSaved(r.suggestComplete);
    },
  });
  const results: Exclude<ExamResult, "SCHEDULED">[] = ["PASSED", "FAILED", "ABSENT"];
  return (
    <Dialog open onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Result: {examTitle(exam)}</DialogTitle>
          <DialogDescription>{formatDay(exam.examDate)}</DialogDescription>
        </DialogHeader>
        {future ? (
          <p className="rounded-md bg-amber-100 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
            This exam is on {formatDay(exam.examDate)}. Record the result after it happens.
          </p>
        ) : null}
        <FormError messages={save.error instanceof ApiError ? save.error.messages : null} />
        <div className="grid gap-4">
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Result">
            {results.map((r) => (
              <label
                key={r}
                className={cn("flex cursor-pointer items-center justify-center gap-2 rounded-md border px-3 py-2 text-sm", result === r && "border-primary bg-primary/5 font-medium")}
              >
                <input type="radio" name="result" className="sr-only" checked={result === r} onChange={() => setResult(r)} />
                {EXAM_RESULT_LABELS[r]}
              </label>
            ))}
          </div>
          {result !== "ABSENT" ? (
            <div className="grid grid-cols-2 gap-4">
              <FormField label="Score (optional)" name="score" inputMode="numeric" value={score} onChange={(e) => setScore(e.target.value.replace(/\D/g, ""))} />
              <FormField label="Out of" name="out-of" inputMode="numeric" value={outOf} onChange={(e) => setOutOf(e.target.value.replace(/\D/g, ""))} />
            </div>
          ) : null}
          <div className="grid gap-1.5">
            <Label htmlFor="result-notes">Notes (optional)</Label>
            <Textarea id="result-notes" rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Practise reversing before the next attempt" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={future || save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? "Saving…" : "Save result"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
