"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { PermissionGate } from "@/components/permission-gate";
import { FormError } from "@/components/form-field";
import { ClassPicker } from "@/components/class-picker";
import { DeleteRecordButton } from "@/components/delete-record-button";
import { useCan, useMe } from "@/hooks/use-me";
import { api, ApiError } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import {
  WEEKDAYS,
  formatMinute,
  fullName,
  parseTime,
  todayIn,
  zonedToUtc,
  type Instructor,
  type WorkingHours,
} from "@/lib/scheduling";

export default function InstructorPage() {
  return (
    <PermissionGate permission="instructor.read">
      <InstructorDetail />
    </PermissionGate>
  );
}

function useInstructor(id: string) {
  return useQuery({
    queryKey: ["instructor", id],
    queryFn: ({ signal }) => api<Instructor>(`/instructors/${id}`, { signal }),
  });
}

function InstructorDetail() {
  const { id } = useParams<{ id: string }>();
  const can = useCan();
  const instructor = useInstructor(id);
  const manage = can("instructor.manage");

  if (instructor.isError) {
    return <FormError messages={instructor.error instanceof ApiError ? instructor.error.messages : ["Could not load."]} />;
  }
  if (!instructor.data) return <Skeleton className="h-96 w-full" />;
  const i = instructor.data;
  return (
    <>
      <Link href="/dashboard/instructors" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Instructors
      </Link>
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold tracking-tight">{fullName(i)}</h1>
        {!i.isActive ? <Badge variant="secondary">Inactive</Badge> : null}
        <span className="text-sm text-muted-foreground">{i.email}</span>
        {manage ? (
          <div className="ml-auto">
            <DeleteRecordButton
              path={`/instructors/${i.id}`}
              title={`Remove ${fullName(i)} as an instructor?`}
              description="They are removed from the instructor list and can't be booked for lessons. Their staff account stays (delete that from Staff & users if needed), and past lessons still show their name. An instructor with upcoming lessons can't be removed: move or cancel those lessons first. You can add them as an instructor again later."
              successMessage={`${fullName(i)} removed from instructors`}
              backTo="/dashboard/instructors"
              invalidate={[["instructors"], ["instructor-candidates"], ["availability"]]}
            />
          </div>
        ) : null}
      </div>
      {!i.hasInstructorRole ? (
        <p className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          This account doesn’t have the <strong>Instructor</strong> role, so they can’t open “My lessons” unless another role
          (such as School Admin) already lets them record attendance. Add the role on the{" "}
          <Link href={`/dashboard/staff/${i.userId}`} className="underline">
            staff page
          </Link>{" "}
          if needed.
        </p>
      ) : null}
      <div className="grid gap-6 lg:grid-cols-2">
        <ProfileCard key={`p-${i.isActive}-${i.vehicleClasses.length}`} instructor={i} manage={manage} />
        <WorkingHoursCard key={`h-${JSON.stringify(i.workingHours)}`} instructor={i} manage={manage} />
        <LeaveCard instructor={i} manage={manage} />
      </div>
    </>
  );
}

function ProfileCard({ instructor: i, manage }: { instructor: Instructor; manage: boolean }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    licenceNo: i.licenceNo ?? "",
    licenceExpiry: i.licenceExpiry ?? "",
    instructorLicenceNo: i.instructorLicenceNo ?? "",
    instructorLicenceExpiry: i.instructorLicenceExpiry ?? "",
    notes: i.notes ?? "",
    vehicleClasses: i.vehicleClasses.map((c) => c.code),
    isActive: i.isActive,
  });
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));
  const save = useMutation({
    mutationFn: () => api<Instructor>(`/instructors/${i.id}`, { method: "PATCH", body: form }),
    onSuccess: (saved) => {
      queryClient.setQueryData(["instructor", i.id], saved);
      queryClient.invalidateQueries({ queryKey: ["instructors"] });
      toast.success("Instructor saved");
    },
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Profile</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">
        <FormError messages={save.error instanceof ApiError ? save.error.messages : null} />
        <ClassPicker label="Classes they teach" value={form.vehicleClasses} onChange={(v) => set("vehicleClasses", v)} disabled={!manage} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Driving licence no" value={form.licenceNo} onChange={(v) => set("licenceNo", v)} disabled={!manage} />
          <Field label="Licence expiry" type="date" value={form.licenceExpiry} onChange={(v) => set("licenceExpiry", v)} disabled={!manage} />
          <Field label="Instructor licence no" value={form.instructorLicenceNo} onChange={(v) => set("instructorLicenceNo", v)} disabled={!manage} />
          <Field label="Instructor licence expiry" type="date" value={form.instructorLicenceExpiry} onChange={(v) => set("instructorLicenceExpiry", v)} disabled={!manage} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="instructor-notes">Notes</Label>
          <Textarea id="instructor-notes" rows={2} value={form.notes} disabled={!manage} onChange={(e) => set("notes", e.target.value)} />
        </div>
        {manage ? (
          <>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={form.isActive} onCheckedChange={(v) => set("isActive", !!v)} />
              Active (can be booked)
            </label>
            <Button className="justify-self-start" disabled={save.isPending || form.vehicleClasses.length === 0} onClick={() => save.mutate()}>
              {save.isPending ? "Saving…" : "Save profile"}
            </Button>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  disabled,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  disabled?: boolean;
}) {
  const id = label.toLowerCase().replace(/\W+/g, "-");
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type={type} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

/** One row per working day; a day can have two periods (e.g. a lunch break). */
function WorkingHoursCard({ instructor: i, manage }: { instructor: Instructor; manage: boolean }) {
  const queryClient = useQueryClient();
  const [hours, setHours] = useState<WorkingHours[]>(i.workingHours);
  const save = useMutation({
    mutationFn: () => api<Instructor>(`/instructors/${i.id}/working-hours`, { method: "PUT", body: { hours } }),
    onSuccess: (saved) => {
      queryClient.setQueryData(["instructor", i.id], saved);
      queryClient.invalidateQueries({ queryKey: ["instructors"] });
      queryClient.invalidateQueries({ queryKey: ["availability"] });
      toast.success("Working hours saved");
    },
  });
  const update = (index: number, patch: Partial<WorkingHours>) =>
    setHours((h) => h.map((row, n) => (n === index ? { ...row, ...patch } : row)));

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Weekly working hours</CardTitle>
        <CardDescription>Lessons can only be booked inside these hours.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        <FormError messages={save.error instanceof ApiError ? save.error.messages : null} />
        {WEEKDAYS.map((name, weekday) => {
          const rows = hours.map((h, index) => ({ ...h, index })).filter((h) => h.weekday === weekday);
          return (
            <div key={weekday} className="grid grid-cols-[5.5rem_1fr] items-start gap-2 text-sm">
              <span className="pt-1.5 font-medium">{name}</span>
              <div className="grid gap-1.5">
                {rows.length === 0 ? <span className="pt-1.5 text-muted-foreground">Not working</span> : null}
                {rows.map((r) => (
                  <div key={r.index} className="flex items-center gap-1.5">
                    <Input
                      type="time"
                      step={900}
                      aria-label={`${name} start`}
                      className="w-28"
                      disabled={!manage}
                      value={formatMinute(r.startMinute)}
                      onChange={(e) => e.target.value && update(r.index, { startMinute: parseTime(e.target.value) })}
                    />
                    <span>–</span>
                    <Input
                      type="time"
                      step={900}
                      aria-label={`${name} end`}
                      className="w-28"
                      disabled={!manage}
                      value={formatMinute(r.endMinute)}
                      onChange={(e) => e.target.value && update(r.index, { endMinute: parseTime(e.target.value) })}
                    />
                    {manage ? (
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Remove ${name} hours`}
                        onClick={() => setHours((h) => h.filter((_, n) => n !== r.index))}
                      >
                        <Trash2 />
                      </Button>
                    ) : null}
                  </div>
                ))}
                {manage && rows.length < 2 ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="justify-self-start"
                    onClick={() =>
                      setHours((h) => [
                        ...h,
                        rows.length === 0
                          ? { weekday, startMinute: 480, endMinute: 1020 }
                          : { weekday, startMinute: rows[0].endMinute + 60, endMinute: Math.min(rows[0].endMinute + 240, 1440) },
                      ])
                    }
                  >
                    <Plus /> {rows.length === 0 ? "Add hours" : "Add second period"}
                  </Button>
                ) : null}
              </div>
            </div>
          );
        })}
        {manage ? (
          <Button className="justify-self-start" disabled={save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? "Saving…" : "Save hours"}
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}

function LeaveCard({ instructor: i, manage }: { instructor: Instructor; manage: boolean }) {
  const { data: me } = useMe();
  const tz = me?.school.timezone ?? "Asia/Colombo";
  const queryClient = useQueryClient();
  const today = todayIn(tz);
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [reason, setReason] = useState("");
  const [clashes, setClashes] = useState<{ id: string; startAt: string; learner: { nameWithInitials: string } }[]>([]);
  const add = useMutation({
    mutationFn: () =>
      api<{ instructor: Instructor; clashingBookings: typeof clashes }>(`/instructors/${i.id}/leave`, {
        method: "POST",
        body: {
          // Whole days in school time.
          startAt: zonedToUtc(from, 0, tz),
          endAt: zonedToUtc(to, 1440, tz),
          reason: reason.trim() || undefined,
        },
      }),
    onSuccess: (res) => {
      queryClient.setQueryData(["instructor", i.id], res.instructor);
      queryClient.invalidateQueries({ queryKey: ["availability"] });
      setClashes(res.clashingBookings);
      setReason("");
      toast.success("Leave added");
    },
  });
  const remove = useMutation({
    mutationFn: (leaveId: string) => api<Instructor>(`/instructors/${i.id}/leave/${leaveId}`, { method: "DELETE" }),
    onSuccess: (saved) => {
      queryClient.setQueryData(["instructor", i.id], saved);
      queryClient.invalidateQueries({ queryKey: ["availability"] });
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Leave</CardTitle>
        <CardDescription>No lessons can be booked during leave.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 text-sm">
        {i.leave.length === 0 ? (
          <p className="text-muted-foreground">No upcoming leave.</p>
        ) : (
          <ul className="grid gap-1.5">
            {i.leave.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-2 rounded-md border px-2 py-1.5">
                <span>
                  {formatDateTime(l.startAt, tz)} → {formatDateTime(l.endAt, tz)}
                  {l.reason ? <span className="text-muted-foreground"> · {l.reason}</span> : null}
                </span>
                {manage ? (
                  <Button variant="ghost" size="icon-sm" aria-label="Remove leave" onClick={() => remove.mutate(l.id)}>
                    <Trash2 />
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {clashes.length > 0 ? (
          <div className="rounded-md border border-amber-300 bg-amber-50 p-2 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            <p className="font-medium">These lessons fall in the leave. Reschedule them from the calendar:</p>
            <ul className="mt-1 list-inside list-disc">
              {clashes.map((c) => (
                <li key={c.id}>
                  {formatDateTime(c.startAt, tz)} · {c.learner.nameWithInitials}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {manage ? (
          <div className="grid gap-2 border-t pt-3">
            <FormError messages={add.error instanceof ApiError ? add.error.messages : null} />
            <div className="grid gap-2 sm:grid-cols-2">
              <Field label="From (whole day)" type="date" value={from} onChange={(v) => { setFrom(v); if (v > to) setTo(v); }} />
              <Field label="To (whole day)" type="date" value={to} onChange={setTo} />
            </div>
            <Field label="Reason (optional)" value={reason} onChange={setReason} />
            <Button className="justify-self-start" variant="outline" disabled={add.isPending || !from || !to || to < from} onClick={() => add.mutate()}>
              {add.isPending ? "Adding…" : "Add leave"}
            </Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
