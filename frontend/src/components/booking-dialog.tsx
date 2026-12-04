"use client";

import { useEffect, useRef, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Search } from "lucide-react";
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
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { FormError } from "@/components/form-field";
import { useMe } from "@/hooks/use-me";
import { api, ApiError, qs } from "@/lib/api";
import type { Learner } from "@/lib/learners";
import type { Paginated } from "@/lib/types";
import {
  formatLongDate,
  formatTime,
  fullName,
  todayIn,
  utcToZoned,
  type Availability,
  type Booking,
} from "@/lib/scheduling";
import { cn } from "@/lib/utils";

const selectClass =
  "h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";

function invalidateBookings(queryClient: ReturnType<typeof useQueryClient>) {
  queryClient.invalidateQueries({ queryKey: ["bookings"] });
  queryClient.invalidateQueries({ queryKey: ["learner-bookings"] });
  queryClient.invalidateQueries({ queryKey: ["availability"] });
  queryClient.invalidateQueries({ queryKey: ["learner"] });
  queryClient.invalidateQueries({ queryKey: ["learners"] });
}

/** New lesson: learner → class → date → free time → instructor & vehicle. */
export function NewBookingDialog({
  open,
  onOpenChange,
  learner: presetLearner,
  date: presetDate,
  time: presetTime,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  learner?: Learner;
  date?: string;
  time?: string;
}) {
  const { data: me } = useMe();
  const tz = me?.school.timezone ?? "Asia/Colombo";
  const queryClient = useQueryClient();
  const [learner, setLearner] = useState<Learner | null>(presetLearner ?? null);
  const [vehicleClass, setVehicleClass] = useState(presetLearner?.vehicleClasses[0]?.code ?? "");
  const [date, setDate] = useState(presetDate ?? todayIn(tz));
  const [selection, setSelection] = useState<Selection | null>(null);
  const [location, setLocation] = useState("");
  const [notes, setNotes] = useState("");

  const book = useMutation({
    mutationFn: () =>
      api<Booking>("/bookings", {
        method: "POST",
        body: {
          learnerId: learner!.id,
          vehicleClass,
          startAt: selection!.startAt,
          instructorId: selection!.instructorId,
          vehicleId: selection!.vehicleId || null,
          location: location.trim() || undefined,
          notes: notes.trim() || undefined,
        },
      }),
    onSuccess: (b) => {
      toast.success(`Booked ${b.learner.nameWithInitials} on ${formatLongDate(utcToZoned(b.startAt, tz).date)} at ${formatTime(b.startAt, tz)}`);
      invalidateBookings(queryClient);
      onOpenChange(false);
    },
    onError: () => queryClient.invalidateQueries({ queryKey: ["availability"] }),
  });

  const chooseLearner = (l: Learner | null) => {
    setLearner(l);
    setVehicleClass(l?.vehicleClasses[0]?.code ?? "");
    setSelection(null);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Book a driving lesson</DialogTitle>
          <DialogDescription>Choose a learner and a free time. Only free instructors and vehicles are offered.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <FormError messages={book.error instanceof ApiError ? book.error.messages : book.error ? ["Could not reach the server."] : null} />

          {presetLearner ? (
            <LearnerSummary learner={presetLearner} />
          ) : (
            <LearnerPicker value={learner} onChange={chooseLearner} />
          )}

          {learner ? (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="booking-class">Vehicle class</Label>
                  <select
                    id="booking-class"
                    className={selectClass}
                    value={vehicleClass}
                    onChange={(e) => {
                      setVehicleClass(e.target.value);
                      setSelection(null);
                    }}
                  >
                    {learner.vehicleClasses.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} — {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="booking-date">Date</Label>
                  <Input
                    id="booking-date"
                    type="date"
                    min={todayIn(tz)}
                    value={date}
                    onChange={(e) => {
                      setDate(e.target.value);
                      setSelection(null);
                    }}
                  />
                </div>
              </div>
              <SlotPicker
                date={date}
                vehicleClass={vehicleClass}
                learnerId={learner.id}
                preferredTime={presetTime}
                value={selection}
                onChange={setSelection}
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="booking-location">Pick-up place (optional)</Label>
                  <Input id="booking-location" value={location} maxLength={200} onChange={(e) => setLocation(e.target.value)} />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="booking-notes">Notes (optional)</Label>
                  <Textarea id="booking-notes" rows={1} value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} />
                </div>
              </div>
            </>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={!learner || !selection || book.isPending} onClick={() => book.mutate()}>
            {book.isPending ? "Booking…" : "Book lesson"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Move a lesson to a new time (and optionally another instructor or vehicle). */
export function RescheduleDialog({
  booking,
  open,
  onOpenChange,
}: {
  booking: Booking;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { data: me } = useMe();
  const tz = me?.school.timezone ?? "Asia/Colombo";
  const queryClient = useQueryClient();
  const current = utcToZoned(booking.startAt, tz);
  const [date, setDate] = useState(current.date);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [reason, setReason] = useState("");

  const move = useMutation({
    mutationFn: () =>
      api<Booking>(`/bookings/${booking.id}`, {
        method: "PATCH",
        body: {
          startAt: selection!.startAt,
          instructorId: selection!.instructorId,
          vehicleId: selection!.vehicleId || null,
          reason: reason.trim(),
        },
      }),
    onSuccess: (b) => {
      toast.success(`Moved to ${formatLongDate(utcToZoned(b.startAt, tz).date)} at ${formatTime(b.startAt, tz)}`);
      invalidateBookings(queryClient);
      onOpenChange(false);
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Reschedule lesson</DialogTitle>
          <DialogDescription>
            {booking.learner.nameWithInitials} · now {formatLongDate(current.date)} at {formatTime(booking.startAt, tz)}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <FormError messages={move.error instanceof ApiError ? move.error.messages : null} />
          <div className="grid gap-1.5 sm:max-w-xs">
            <Label htmlFor="reschedule-date">New date</Label>
            <Input
              id="reschedule-date"
              type="date"
              min={todayIn(tz)}
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setSelection(null);
              }}
            />
          </div>
          <SlotPicker
            date={date}
            vehicleClass={booking.vehicleClass.code}
            learnerId={booking.learner.id}
            excludeBookingId={booking.id}
            durationMinutes={booking.durationMinutes}
            preferredInstructorId={booking.instructor.id}
            preferredVehicleId={booking.vehicle?.id}
            value={selection}
            onChange={setSelection}
          />
          <div className="grid gap-1.5">
            <Label htmlFor="reschedule-reason">Reason *</Label>
            <Textarea
              id="reschedule-reason"
              rows={2}
              maxLength={500}
              placeholder="e.g. Learner asked for a later time"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={!selection || reason.trim().length < 3 || move.isPending} onClick={() => move.mutate()}>
            {move.isPending ? "Saving…" : "Move lesson"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── pieces ─────────────────────────────────────────────────────────────────

interface Selection {
  startAt: string;
  instructorId: string;
  vehicleId: string;
}

function SlotPicker({
  date,
  vehicleClass,
  learnerId,
  excludeBookingId,
  durationMinutes,
  preferredTime,
  preferredInstructorId,
  preferredVehicleId,
  value,
  onChange,
}: {
  date: string;
  vehicleClass: string;
  learnerId: string;
  excludeBookingId?: string;
  durationMinutes?: number;
  preferredTime?: string;
  preferredInstructorId?: string;
  preferredVehicleId?: string;
  value: Selection | null;
  onChange: (s: Selection | null) => void;
}) {
  const availability = useQuery({
    queryKey: ["availability", { date, vehicleClass, learnerId, excludeBookingId, durationMinutes }],
    queryFn: ({ signal }) =>
      api<Availability>(
        `/bookings/availability${qs({ date, vehicleClass, learnerId, excludeBookingId, durationMinutes })}`,
        { signal },
      ),
    enabled: !!date && !!vehicleClass,
  });
  const data = availability.data;
  const slot = data?.slots.find((s) => s.startAt === value?.startAt);

  const pick = (s: Availability["slots"][number]) =>
    onChange({
      startAt: s.startAt,
      instructorId:
        preferredInstructorId && s.instructorIds.includes(preferredInstructorId)
          ? preferredInstructorId
          : s.instructorIds[0],
      vehicleId:
        preferredVehicleId && s.vehicleIds.includes(preferredVehicleId) ? preferredVehicleId : (s.vehicleIds[0] ?? ""),
    });

  // Pre-select a time chosen on the calendar, once its availability loads.
  const preferredUsed = useRef(false);
  useEffect(() => {
    if (preferredUsed.current || !preferredTime || !data) return;
    preferredUsed.current = true;
    const match = data.slots.find((s) => s.time === preferredTime);
    if (match) pick(match);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once when data arrives
  }, [data, preferredTime]);

  if (availability.isPending) return <Skeleton className="h-28 w-full" />;
  if (availability.isError) {
    return <FormError messages={availability.error instanceof ApiError ? availability.error.messages : ["Could not load free times."]} />;
  }
  if (!data) return null;

  const instructorName = (id: string) => {
    const i = data.instructors.find((x) => x.id === id);
    return i ? fullName(i) : "?";
  };

  return (
    <div className="grid gap-3">
      <div>
        <p className="mb-2 text-sm font-medium">
          Free times · {formatLongDate(data.date)} · {data.durationMinutes} min
        </p>
        {data.closed ? (
          <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">The school is closed on this day.</p>
        ) : data.instructors.length === 0 ? (
          <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
            No active instructor teaches class {vehicleClass}. Add the class to an instructor’s profile first.
          </p>
        ) : data.slots.length === 0 ? (
          <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
            No free times on this day. Try another date.
          </p>
        ) : (
          <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-6" role="listbox" aria-label="Free times">
            {data.slots.map((s) => (
              <button
                key={s.startAt}
                type="button"
                role="option"
                aria-selected={value?.startAt === s.startAt}
                onClick={() => pick(s)}
                className={cn(
                  "rounded-md border px-2 py-1.5 text-sm tabular-nums transition-colors hover:bg-muted",
                  value?.startAt === s.startAt && "border-primary bg-primary text-primary-foreground hover:bg-primary/90",
                )}
              >
                {s.time}
              </button>
            ))}
          </div>
        )}
      </div>

      {slot && value ? (
        <div className="grid gap-4 rounded-lg bg-muted/40 p-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="slot-instructor">Instructor</Label>
            {slot.instructorIds.length === 1 ? (
              <p className="flex h-8 items-center text-sm">{instructorName(slot.instructorIds[0])}</p>
            ) : (
              <select
                id="slot-instructor"
                className={selectClass}
                value={value.instructorId}
                onChange={(e) => onChange({ ...value, instructorId: e.target.value })}
              >
                {slot.instructorIds.map((id) => (
                  <option key={id} value={id}>
                    {instructorName(id)}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="slot-vehicle">Vehicle</Label>
            <select
              id="slot-vehicle"
              className={selectClass}
              value={value.vehicleId}
              onChange={(e) => onChange({ ...value, vehicleId: e.target.value })}
            >
              {slot.vehicleIds.map((id) => {
                const v = data.vehicles.find((x) => x.id === id)!;
                return (
                  <option key={id} value={id}>
                    {v.registrationNo} — {v.make} {v.model}
                  </option>
                );
              })}
              <option value="">No school vehicle (learner’s own)</option>
            </select>
            {data.vehicles.length === 0 ? (
              <p className="text-xs text-muted-foreground">No class {vehicleClass} vehicle is available.</p>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function LearnerSummary({ learner }: { learner: Learner }) {
  return (
    <div className="rounded-lg border p-3 text-sm">
      <p className="font-medium">{learner.nameWithInitials}</p>
      <p className="text-muted-foreground">
        {learner.registrationNo} · classes {learner.vehicleClasses.map((c) => c.code).join(", ")}
      </p>
    </div>
  );
}

function LearnerPicker({ value, onChange }: { value: Learner | null; onChange: (l: Learner | null) => void }) {
  const [search, setSearch] = useState("");
  const results = useQuery({
    queryKey: ["learners", "picker", search],
    queryFn: ({ signal }) =>
      api<Paginated<Learner>>(`/learners${qs({ search, pageSize: 8, sort: "registrationNo" })}`, { signal }),
    enabled: !value,
    placeholderData: keepPreviousData,
  });

  if (value) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-lg border p-3 text-sm">
        <div>
          <p className="font-medium">{value.nameWithInitials}</p>
          <p className="text-muted-foreground">
            {value.registrationNo} · classes {value.vehicleClasses.map((c) => c.code).join(", ")}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => onChange(null)}>
          Change
        </Button>
      </div>
    );
  }
  const bookable = (l: Learner) => ["LEAD", "REGISTERED", "ACTIVE"].includes(l.status);
  return (
    <div className="grid gap-2">
      <Label htmlFor="learner-search">Learner</Label>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          id="learner-search"
          type="search"
          autoFocus
          placeholder="Reg. no, name or phone"
          className="pl-8"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <ul className="grid max-h-56 gap-1 overflow-y-auto">
        {results.data?.items.map((l) => (
          <li key={l.id}>
            <button
              type="button"
              disabled={!bookable(l)}
              onClick={() => onChange(l)}
              className="w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted disabled:opacity-50"
            >
              <span className="font-medium">{l.nameWithInitials}</span>{" "}
              <span className="text-muted-foreground">
                · {l.registrationNo} · {l.vehicleClasses.map((c) => c.code).join(", ")}
                {!bookable(l) ? " · can’t be booked" : ""}
              </span>
            </button>
          </li>
        ))}
        {results.data && results.data.items.length === 0 ? (
          <li className="px-2 py-1.5 text-sm text-muted-foreground">No learners found.</li>
        ) : null}
      </ul>
    </div>
  );
}
