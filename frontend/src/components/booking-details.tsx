"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarClock, Car, ClipboardCheck, MapPin, Phone, Star, User, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FormError } from "@/components/form-field";
import { RescheduleDialog } from "@/components/booking-dialog";
import { useCan, useMe } from "@/hooks/use-me";
import { useNow } from "@/hooks/use-now";
import { api, ApiError } from "@/lib/api";
import {
  ATTENDANCE_LABELS,
  BOOKING_STATUS_STYLES,
  FEEDBACK_SKILLS,
  formatLongDate,
  formatTime,
  fullName,
  utcToZoned,
  type Attendance,
  type Booking,
} from "@/lib/scheduling";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";

export function BookingStatusPill({ status }: { status: Booking["status"] }) {
  const t = useT();
  return (
    <span className={cn("inline-flex rounded-md border px-1.5 py-0.5 text-xs font-medium", BOOKING_STATUS_STYLES[status])}>
      {t(`booking.${status}`)}
    </span>
  );
}

function refresh(queryClient: ReturnType<typeof useQueryClient>) {
  queryClient.invalidateQueries({ queryKey: ["bookings"] });
  queryClient.invalidateQueries({ queryKey: ["learner-bookings"] });
  queryClient.invalidateQueries({ queryKey: ["availability"] });
}

/** Everything about one lesson, with the actions the user is allowed. */
export function BookingDetailsDialog({
  booking,
  onOpenChange,
}: {
  booking: Booking | null;
  onOpenChange: (open: boolean) => void;
}) {
  const { data: me } = useMe();
  const can = useCan();
  const tz = me?.school.timezone ?? "Asia/Colombo";
  const [mode, setMode] = useState<"view" | "reschedule" | "cancel" | "attendance" | "feedback">("view");
  const [current, setCurrent] = useState<Booking | null>(booking);
  const now = useNow();
  // Keep the latest saved copy while the dialog is open.
  const b = current && booking && current.id === booking.id && current.updatedAt >= booking.updatedAt ? current : booking;
  if (!b) return null;

  const started = new Date(b.startAt).getTime() <= now + 15 * 60_000;
  const open = b.status === "CONFIRMED" || b.status === "REQUESTED";
  const ownLesson = me?.instructorId === b.instructor.id;
  const canRecord = can("attendance.record_any") || (can("attendance.record") && ownLesson);
  const canManage = can("booking.manage");
  const day = utcToZoned(b.startAt, tz).date;

  const close = () => {
    setMode("view");
    onOpenChange(false);
  };
  const saved = (next: Booking) => {
    setCurrent(next);
    setMode("view");
  };

  if (mode === "reschedule") {
    return (
      <RescheduleDialog
        booking={b}
        open
        onOpenChange={(o) => {
          if (!o) close();
        }}
      />
    );
  }

  return (
    <Dialog open onOpenChange={(o) => (o ? null : close())}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            {b.learner.nameWithInitials} <BookingStatusPill status={b.status} />
          </DialogTitle>
          <DialogDescription>
            {formatLongDate(day)} · {formatTime(b.startAt, tz)}–{formatTime(b.endAt, tz)} · class {b.vehicleClass.code}
          </DialogDescription>
        </DialogHeader>

        {mode === "view" ? (
          <>
            <dl className="grid gap-2 text-sm">
              <Row icon={User} label="Learner">
                <Link href={`/dashboard/learners/${b.learner.id}`} className="underline-offset-4 hover:underline">
                  {b.learner.fullName}
                </Link>{" "}
                <span className="text-muted-foreground">({b.learner.registrationNo})</span>
              </Row>
              {b.learner.mobile || b.learner.telephone ? (
                <Row icon={Phone} label="Phone">
                  <a href={`tel:${b.learner.mobile ?? b.learner.telephone}`} className="underline-offset-4 hover:underline">
                    {b.learner.mobile ?? b.learner.telephone}
                  </a>
                </Row>
              ) : null}
              <Row icon={ClipboardCheck} label="Instructor">
                {fullName(b.instructor)}
              </Row>
              <Row icon={Car} label="Vehicle">
                {b.vehicle ? `${b.vehicle.registrationNo} — ${b.vehicle.make} ${b.vehicle.model}` : "Learner’s own / none"}
              </Row>
              {b.location ? (
                <Row icon={MapPin} label="Pick-up">
                  {b.location}
                </Row>
              ) : null}
              {b.rescheduleCount > 0 ? (
                <Row icon={CalendarClock} label="Rescheduled">
                  {b.rescheduleCount} {b.rescheduleCount === 1 ? "time" : "times"}
                </Row>
              ) : null}
              {b.notes ? <p className="rounded-md bg-muted/50 p-2">{b.notes}</p> : null}
              {b.status === "CANCELLED" ? (
                <p className="rounded-md bg-muted p-2">Cancelled: {b.cancelReason}</p>
              ) : null}
              {b.attendance ? (
                <p className="rounded-md bg-muted/50 p-2">
                  <strong>{ATTENDANCE_LABELS[b.attendance]}</strong>
                  {b.attendance !== "ABSENT" && b.actualMinutes != null ? ` · ${b.actualMinutes} min driven` : ""}
                  {b.attendanceNotes ? ` · ${b.attendanceNotes}` : ""}
                </p>
              ) : null}
              {b.feedbackRatings ? <FeedbackView booking={b} /> : null}
            </dl>
            <DialogFooter className="flex-wrap">
              {canManage && open ? (
                <>
                  <Button variant="outline" onClick={() => setMode("cancel")}>
                    <X /> Cancel lesson
                  </Button>
                  <Button variant="outline" onClick={() => setMode("reschedule")}>
                    <CalendarClock /> Reschedule
                  </Button>
                </>
              ) : null}
              {canRecord && started && b.status !== "CANCELLED" ? (
                <Button variant={b.attendance ? "outline" : "default"} onClick={() => setMode("attendance")}>
                  {b.attendance ? "Correct attendance" : "Mark attendance"}
                </Button>
              ) : null}
              {canRecord && b.status === "COMPLETED" ? (
                <Button onClick={() => setMode("feedback")}>
                  <Star /> {b.feedbackRatings ? "Edit feedback" : "Add feedback"}
                </Button>
              ) : null}
            </DialogFooter>
          </>
        ) : mode === "cancel" ? (
          <CancelForm booking={b} onDone={saved} onBack={() => setMode("view")} />
        ) : mode === "attendance" ? (
          <AttendanceForm booking={b} onDone={saved} onBack={() => setMode("view")} />
        ) : (
          <FeedbackForm booking={b} onDone={saved} onBack={() => setMode("view")} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Row({ icon: Icon, label, children }: { icon: typeof User; label: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-2">
      <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
      <dt className="sr-only">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function FeedbackView({ booking }: { booking: Booking }) {
  return (
    <div className="rounded-md border p-2">
      <p className="mb-1 font-medium">Feedback</p>
      <ul className="grid gap-0.5">
        {FEEDBACK_SKILLS.filter(([k]) => booking.feedbackRatings?.[k]).map(([k, label]) => (
          <li key={k} className="flex justify-between gap-2">
            <span>{label}</span>
            <Stars value={booking.feedbackRatings![k]} />
          </li>
        ))}
      </ul>
      {booking.feedbackNotes ? <p className="mt-1 text-muted-foreground">{booking.feedbackNotes}</p> : null}
    </div>
  );
}

function Stars({ value }: { value: number }) {
  return (
    <span aria-label={`${value} out of 5`} className="tracking-tight text-amber-500">
      {"★".repeat(value)}
      <span className="text-muted-foreground/40">{"★".repeat(5 - value)}</span>
    </span>
  );
}

function CancelForm({ booking, onDone, onBack }: FormProps) {
  const queryClient = useQueryClient();
  const [reason, setReason] = useState("");
  const cancel = useMutation({
    mutationFn: () => api<Booking>(`/bookings/${booking.id}/cancel`, { method: "POST", body: { reason: reason.trim() } }),
    onSuccess: (b) => {
      toast.success("Lesson cancelled");
      refresh(queryClient);
      onDone(b);
    },
  });
  return (
    <>
      <div className="grid gap-3">
        <FormError messages={cancel.error instanceof ApiError ? cancel.error.messages : null} />
        <div className="grid gap-1.5">
          <Label htmlFor="cancel-reason">Reason *</Label>
          <Textarea id="cancel-reason" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          <p className="text-xs text-muted-foreground">The lesson stays in the history as cancelled. You can book a new time afterwards.</p>
        </div>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onBack}>
          Back
        </Button>
        <Button variant="destructive" disabled={reason.trim().length < 3 || cancel.isPending} onClick={() => cancel.mutate()}>
          {cancel.isPending ? "Cancelling…" : "Cancel lesson"}
        </Button>
      </DialogFooter>
    </>
  );
}

function AttendanceForm({ booking, onDone, onBack }: FormProps) {
  const queryClient = useQueryClient();
  const [attendance, setAttendance] = useState<Attendance>(booking.attendance ?? "PRESENT");
  const [minutes, setMinutes] = useState(String(booking.actualMinutes ?? booking.durationMinutes));
  const [notes, setNotes] = useState(booking.attendanceNotes ?? "");
  const save = useMutation({
    mutationFn: () =>
      api<Booking>(`/bookings/${booking.id}/attendance`, {
        method: "POST",
        body: {
          attendance,
          actualMinutes: attendance === "ABSENT" ? undefined : Number(minutes) || booking.durationMinutes,
          notes: notes.trim() || undefined,
        },
      }),
    onSuccess: (b) => {
      toast.success("Attendance saved");
      refresh(queryClient);
      onDone(b);
    },
  });
  return (
    <>
      <div className="grid gap-3">
        <FormError messages={save.error instanceof ApiError ? save.error.messages : null} />
        <fieldset className="grid gap-1.5">
          <legend className="mb-1 text-sm font-medium">Attendance</legend>
          <div className="grid grid-cols-3 gap-2">
            {(["PRESENT", "LATE", "ABSENT"] as Attendance[]).map((a) => (
              <button
                key={a}
                type="button"
                aria-pressed={attendance === a}
                onClick={() => setAttendance(a)}
                className={cn(
                  "rounded-lg border px-2 py-2 text-sm hover:bg-muted",
                  attendance === a && "border-primary bg-primary text-primary-foreground hover:bg-primary/90",
                )}
              >
                {ATTENDANCE_LABELS[a]}
              </button>
            ))}
          </div>
        </fieldset>
        {attendance !== "ABSENT" ? (
          <div className="grid gap-1.5 sm:max-w-40">
            <Label htmlFor="actual-minutes">Minutes driven</Label>
            <Input id="actual-minutes" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value.replace(/\D/g, ""))} />
          </div>
        ) : null}
        <div className="grid gap-1.5">
          <Label htmlFor="attendance-notes">Notes (optional)</Label>
          <Textarea id="attendance-notes" rows={2} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onBack}>
          Back
        </Button>
        <Button disabled={save.isPending} onClick={() => save.mutate()}>
          {save.isPending ? "Saving…" : "Save attendance"}
        </Button>
      </DialogFooter>
    </>
  );
}

function FeedbackForm({ booking, onDone, onBack }: FormProps) {
  const queryClient = useQueryClient();
  const [ratings, setRatings] = useState<Record<string, number>>(booking.feedbackRatings ?? {});
  const [notes, setNotes] = useState(booking.feedbackNotes ?? "");
  const save = useMutation({
    mutationFn: () =>
      api<Booking>(`/bookings/${booking.id}/feedback`, {
        method: "POST",
        body: { ratings, notes: notes.trim() || undefined },
      }),
    onSuccess: (b) => {
      toast.success("Feedback saved");
      refresh(queryClient);
      onDone(b);
    },
  });
  return (
    <>
      <div className="grid gap-3">
        <FormError messages={save.error instanceof ApiError ? save.error.messages : null} />
        <p className="text-sm text-muted-foreground">Rate the skills you worked on (1 = needs work, 5 = excellent).</p>
        <ul className="grid gap-1.5">
          {FEEDBACK_SKILLS.map(([key, label]) => (
            <li key={key} className="flex items-center justify-between gap-2 text-sm">
              <span>{label}</span>
              <span className="flex gap-1" role="radiogroup" aria-label={label}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    role="radio"
                    aria-checked={ratings[key] === n}
                    aria-label={`${n}`}
                    onClick={() =>
                      setRatings((r) => {
                        const next = { ...r };
                        if (next[key] === n) delete next[key];
                        else next[key] = n;
                        return next;
                      })
                    }
                    className={cn(
                      "size-7 rounded-md border text-xs tabular-nums hover:bg-muted",
                      ratings[key] === n && "border-primary bg-primary text-primary-foreground hover:bg-primary/90",
                    )}
                  >
                    {n}
                  </button>
                ))}
              </span>
            </li>
          ))}
        </ul>
        <div className="grid gap-1.5">
          <Label htmlFor="feedback-notes">What to practise next (optional)</Label>
          <Textarea id="feedback-notes" rows={2} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onBack}>
          Back
        </Button>
        <Button disabled={Object.keys(ratings).length === 0 || save.isPending} onClick={() => save.mutate()}>
          {save.isPending ? "Saving…" : "Save feedback"}
        </Button>
      </DialogFooter>
    </>
  );
}

interface FormProps {
  booking: Booking;
  onDone: (b: Booking) => void;
  onBack: () => void;
}
