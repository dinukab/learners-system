"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, EyeOff, Pencil, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { BiLabel } from "@/components/bi-label";
import { FormError } from "@/components/form-field";
import { LearnerStatusBadge } from "@/components/learner-status-badge";
import { LearnerLessons } from "@/components/learner-lessons";
import { LearnerLearning } from "@/components/learner-learning";
import { LearnerAccount } from "@/components/learner-account";
import { LearnerExams } from "@/components/learner-exams";
import { LearnerPortalCard } from "@/components/learner-portal-card";
import { useCan, useMe } from "@/hooks/use-me";
import { DeleteRecordButton } from "@/components/delete-record-button";
import { api, ApiError } from "@/lib/api";
import { formatDateTime, humanize } from "@/lib/format";
import {
  LABELS,
  LEARNER_STATUS_LABELS,
  ageOn,
  formatFormDate,
  type LabelKey,
  type Learner,
  type LearnerStatus,
  type TimelineEntry,
} from "@/lib/learners";
import { useLearner } from "../use-learner";

export function LearnerDetail({ id }: { id: string }) {
  const can = useCan();
  const learner = useLearner(id);

  if (learner.isError) {
    return (
      <FormError
        messages={learner.error instanceof ApiError ? learner.error.messages : ["Could not load the learner."]}
      />
    );
  }
  if (!learner.data) {
    return (
      <div className="grid gap-4">
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }
  const l = learner.data;
  return (
    <>
      <Link
        href="/dashboard/learners"
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> Learners
      </Link>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">{l.nameWithInitials}</h1>
            <LearnerStatusBadge status={l.status} />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            <span className="font-mono tabular-nums">{l.registrationNo}</span>
            {l.paperRegNo ? <> · paper no {l.paperRegNo}</> : null} · registered {formatFormDate(l.registeredOn)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" render={<Link href={`/dashboard/learners/${l.id}/print`} />}>
            <Printer /> Print form
          </Button>
          {can("learner.update") ? (
            <>
              <StatusButton learner={l} />
              <Button render={<Link href={`/dashboard/learners/${l.id}/edit`} />}>
                <Pencil /> Edit
              </Button>
            </>
          ) : null}
          {can("learner.deactivate") ? (
            <DeleteRecordButton
              size="default"
              path={`/learners/${l.id}`}
              title={`Delete ${l.nameWithInitials} (${l.registrationNo})?`}
              description={
                <>
                  The learner is removed from the learner list, search, bookings, fees and reports. Their WhatsApp
                  link and portal account stop working. Receipts and past lessons keep their name, and the same
                  NIC can be registered again later. Their registration number is not reused.
                  <br />
                  <br />
                  You can&apos;t delete a learner who has upcoming lessons or exams, owes money, or has money in
                  credit. This can&apos;t be undone. To only stop their training, use <strong>Change status →
                  Withdrawn</strong> instead.
                </>
              }
              successMessage={`${l.nameWithInitials} deleted`}
              backTo="/dashboard/learners"
              invalidate={[["learners"], ["balances"], ["dashboard"]]}
            />
          ) : null}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="grid content-start gap-6">
          <LearnerLessons learner={l} />
          <LearnerLearning learnerId={l.id} />
          <LearnerAccount learnerId={l.id} />
          <LearnerExams learner={l} />
          <RegistrationDetails learner={l} />
          <Timeline id={l.id} />
        </div>
        <div className="grid content-start gap-6">
          <LearnerPortalCard learner={l} />
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Record</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-1 text-sm text-muted-foreground">
              <RecordDates learner={l} />
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}

function RecordDates({ learner }: { learner: Learner }) {
  const { data: me } = useMe();
  const tz = me?.school.timezone;
  return (
    <>
      <p>
        Added {formatDateTime(learner.createdAt, tz)}
        {learner.createdBy ? ` by ${learner.createdBy.firstName} ${learner.createdBy.lastName}` : ""}
      </p>
      <p>Last changed {formatDateTime(learner.updatedAt, tz)}</p>
    </>
  );
}

function RegistrationDetails({ learner: l }: { learner: Learner }) {
  const age = ageOn(l.dateOfBirth);
  const rows: [number | null, LabelKey, ReactNode][] = [
    [1, "fullName", l.fullName],
    [2, "nameWithInitials", l.nameWithInitials],
    [
      3,
      "vehicleClasses",
      <span key="c" className="flex flex-wrap gap-1.5">
        {l.vehicleClasses.map((c) => (
          <span key={c.code} title={c.name} className="rounded-md border px-1.5 py-0.5 text-xs font-semibold">
            {c.code}
          </span>
        ))}
      </span>,
    ],
    [4, "personalAddress", <span key="a" className="whitespace-pre-line">{l.personalAddress}</span>],
    [null, "officeAddress", l.officeAddress],
    [null, "telephone", l.telephone],
    [null, "mobile", l.mobile],
    [null, "email", l.email],
    [5, "nic", l.nic],
    [6, "dateOfBirth", `${formatFormDate(l.dateOfBirth)}${age != null ? ` (age ${age})` : ""}`],
    [7, "heightCm", l.heightCm ? `${l.heightCm} cm` : null],
    [8, "nationality", l.nationality],
    [9, "birthCertificateNo", l.birthCertificateNo],
    [10, "drivingLicenceNo", l.drivingLicenceNo],
    [11, "district", l.district],
    [12, "dsOffice", l.dsOffice],
    [13, "olQualification", l.olQualification],
    [null, "alQualification", l.alQualification],
    [14, "occupation", l.occupation],
    [null, "notes", l.notes],
  ];
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Registration details</CardTitle>
        {l.sensitiveHidden ? (
          <CardDescription className="flex items-center gap-1.5">
            <EyeOff className="size-3.5" aria-hidden /> ID numbers are partly hidden for your role.
          </CardDescription>
        ) : null}
      </CardHeader>
      <CardContent>
        <dl className="divide-y">
          {rows.map(([n, key, value]) => (
            <div key={key} className="grid gap-1 py-2.5 sm:grid-cols-[16rem_1fr] sm:gap-4">
              <dt className="text-sm text-muted-foreground">
                {n ? <span className="mr-1 text-xs tabular-nums">{String(n).padStart(2, "0")}.</span> : null}
                <BiLabel field={key} />
              </dt>
              <dd className="text-sm break-words">{value || <span className="text-muted-foreground">—</span>}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}

const NEXT_STATUSES: LearnerStatus[] = ["LEAD", "REGISTERED", "ACTIVE", "ON_HOLD", "COMPLETED", "WITHDRAWN"];

function StatusButton({ learner }: { learner: Learner }) {
  const can = useCan();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<LearnerStatus>(learner.status);
  const [reason, setReason] = useState("");
  const change = useMutation({
    mutationFn: () =>
      api<Learner>(`/learners/${learner.id}/status`, {
        method: "POST",
        body: { status, reason: reason.trim() || undefined },
      }),
    onSuccess: (saved) => {
      queryClient.setQueryData(["learner", saved.id], saved);
      queryClient.invalidateQueries({ queryKey: ["learners"] });
      queryClient.invalidateQueries({ queryKey: ["learner-timeline", saved.id] });
      toast.success(`Status changed to ${LEARNER_STATUS_LABELS[saved.status]}`);
      setOpen(false);
    },
  });
  const options = NEXT_STATUSES.filter((s) => s !== "WITHDRAWN" || can("learner.deactivate"));

  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          setStatus(learner.status);
          setReason("");
          change.reset();
          setOpen(true);
        }}
      >
        Change status
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Change status</DialogTitle>
            <DialogDescription>
              Currently <strong>{LEARNER_STATUS_LABELS[learner.status]}</strong>.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <FormError messages={change.error instanceof ApiError ? change.error.messages : null} />
            <label className="grid gap-1.5 text-sm font-medium">
              New status
              <select
                className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm dark:bg-input/30"
                value={status}
                onChange={(e) => setStatus(e.target.value as LearnerStatus)}
              >
                {options.map((s) => (
                  <option key={s} value={s}>
                    {LEARNER_STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </label>
            {status === "WITHDRAWN" && learner.portalAccount ? (
              <p className="text-sm text-amber-700 dark:text-amber-300">
                Their portal account will be deactivated and signed out.
              </p>
            ) : null}
            <label className="grid gap-1.5 text-sm font-medium">
              Reason (optional)
              <Textarea rows={2} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              variant={status === "WITHDRAWN" ? "destructive" : "default"}
              disabled={change.isPending || status === learner.status}
              onClick={() => change.mutate()}
            >
              {change.isPending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Timeline({ id }: { id: string }) {
  const { data: me } = useMe();
  const timeline = useQuery({
    queryKey: ["learner-timeline", id],
    queryFn: ({ signal }) => api<TimelineEntry[]>(`/learners/${id}/timeline`, { signal }),
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">History</CardTitle>
      </CardHeader>
      <CardContent>
        {timeline.isPending ? (
          <Skeleton className="h-20 w-full" />
        ) : timeline.data?.length ? (
          <ol className="grid gap-3 border-l pl-4">
            {timeline.data.map((e) => (
              <li key={e.id} className="relative text-sm">
                <span className="absolute top-1.5 -left-[1.3rem] size-2 rounded-full bg-primary" aria-hidden />
                <p className="font-medium">{describe(e)}</p>
                <p className="text-xs text-muted-foreground">
                  {formatDateTime(e.createdAt, me?.school.timezone)}
                  {e.actor ? ` · ${e.actor.firstName} ${e.actor.lastName}` : ""}
                </p>
                <Changes entry={e} />
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-muted-foreground">Nothing yet.</p>
        )}
      </CardContent>
    </Card>
  );
}

function describe(e: TimelineEntry): string {
  switch (e.action) {
    case "learner.registered":
      return `Registered as ${String(e.after?.registrationNo ?? "")}`;
    case "learner.updated":
      return "Details changed";
    case "learner.status_changed":
      return `Status: ${LEARNER_STATUS_LABELS[e.before?.status as LearnerStatus] ?? "?"} → ${
        LEARNER_STATUS_LABELS[e.after?.status as LearnerStatus] ?? "?"
      }${e.after?.reason ? ` (${String(e.after.reason)})` : ""}`;
    case "learner.portal_invited":
      return `Portal invitation sent to ${String(e.after?.email ?? "")}`;
    case "learner.portal_invite_resent":
      return "Portal invitation resent";
    default:
      return humanize(e.action);
  }
}

function Changes({ entry }: { entry: TimelineEntry }) {
  if (entry.action !== "learner.updated" || !entry.after) return null;
  const keys = Object.keys(entry.after);
  return (
    <ul className="mt-1 grid gap-0.5 text-xs text-muted-foreground">
      {keys.map((k) => {
        const label = k in LABELS ? LABELS[k as LabelKey][1] : humanize(k);
        return (
          <li key={k}>
            {label}: {show(entry.before?.[k])} → {show(entry.after?.[k])}
          </li>
        );
      })}
    </ul>
  );
}

function show(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (Array.isArray(value)) return value.join(", ");
  return String(value);
}
