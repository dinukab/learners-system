"use client";

import { useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { CalendarPlus, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/page-header";
import { PermissionGate } from "@/components/permission-gate";
import { FormError } from "@/components/form-field";
import { NewBookingDialog } from "@/components/booking-dialog";
import { BookingDetailsDialog, BookingStatusPill } from "@/components/booking-details";
import { useCan, useMe } from "@/hooks/use-me";
import { useNow } from "@/hooks/use-now";
import { useInstructors, useVehicles } from "@/hooks/use-scheduling";
import { api, ApiError, qs } from "@/lib/api";
import {
  BOOKING_STATUS_STYLES,
  addDays,
  formatDayLabel,
  formatMinute,
  formatTime,
  fullName,
  startOfWeek,
  todayIn,
  utcToZoned,
  weekdayOf,
  zonedToUtc,
  type Booking,
} from "@/lib/scheduling";
import { cn } from "@/lib/utils";

const selectClass =
  "h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";
/** Pixels per minute in the week grid. */
const PX = 1.6;

export default function BookingsPage() {
  return (
    <PermissionGate permission="booking.read">
      <Calendar />
    </PermissionGate>
  );
}

function Calendar() {
  const { data: me } = useMe();
  const can = useCan();
  const tz = me?.school.timezone ?? "Asia/Colombo";
  const today = todayIn(tz);
  const [weekStart, setWeekStart] = useState(() => startOfWeek(today));
  const [day, setDay] = useState(today);
  const [instructorId, setInstructorId] = useState("");
  const [vehicleId, setVehicleId] = useState("");
  const [selected, setSelected] = useState<Booking | null>(null);
  const [newBooking, setNewBooking] = useState<{ date?: string; time?: string } | null>(null);
  const instructors = useInstructors();
  const vehicles = useVehicles();

  const school = me?.school;
  const openDays = school?.openDays;
  const days = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).filter((d) =>
        (openDays ?? [1, 2, 3, 4, 5, 6]).includes(weekdayOf(d)),
      ),
    [weekStart, openDays],
  );
  const now = useNow();
  const openMinute = school?.openMinute ?? 480;
  const closeMinute = school?.closeMinute ?? 1020;
  const step = Math.min(school?.lessonMinutes ?? 30, 30);

  const range = {
    from: zonedToUtc(weekStart, 0, tz),
    to: zonedToUtc(addDays(weekStart, 7), 0, tz),
  };
  const bookings = useQuery({
    queryKey: ["bookings", { ...range, instructorId, vehicleId }],
    queryFn: ({ signal }) =>
      api<Booking[]>(`/bookings${qs({ ...range, instructorId, vehicleId })}`, { signal }),
    placeholderData: keepPreviousData,
  });

  const byDay = useMemo(() => {
    const map = new Map<string, Booking[]>();
    for (const b of bookings.data ?? []) {
      const d = utcToZoned(b.startAt, tz).date;
      map.set(d, [...(map.get(d) ?? []), b]);
    }
    return map;
  }, [bookings.data, tz]);

  const moveWeek = (delta: number) => {
    const next = addDays(weekStart, delta * 7);
    setWeekStart(next);
    setDay(next);
  };
  const canBook = can("booking.manage");
  const rows: number[] = [];
  for (let m = openMinute; m < closeMinute; m += step) rows.push(m);

  return (
    <>
      <PageHeader
        title="Lesson calendar"
        description={`Driving lessons, ${formatMinute(openMinute)}–${formatMinute(closeMinute)}. Click a free time to book.`}
        actions={
          canBook ? (
            <Button onClick={() => setNewBooking({})}>
              <CalendarPlus /> Book lesson
            </Button>
          ) : null
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon-sm" aria-label="Previous week" onClick={() => moveWeek(-1)}>
            <ChevronLeft />
          </Button>
          <Button variant="outline" size="sm" onClick={() => { setWeekStart(startOfWeek(today)); setDay(today); }}>
            Today
          </Button>
          <Button variant="outline" size="icon-sm" aria-label="Next week" onClick={() => moveWeek(1)}>
            <ChevronRight />
          </Button>
        </div>
        <span className="text-sm font-medium">
          {formatDayLabel(weekStart)} – {formatDayLabel(addDays(weekStart, 6))}
        </span>
        <div className="ml-auto flex flex-wrap gap-2">
          {(instructors.data?.length ?? 0) > 1 ? (
            <select aria-label="Instructor" className={selectClass} value={instructorId} onChange={(e) => setInstructorId(e.target.value)}>
              <option value="">All instructors</option>
              {instructors.data?.map((i) => (
                <option key={i.id} value={i.id}>
                  {fullName(i)}
                </option>
              ))}
            </select>
          ) : null}
          {(vehicles.data?.length ?? 0) > 0 ? (
            <select aria-label="Vehicle" className={selectClass} value={vehicleId} onChange={(e) => setVehicleId(e.target.value)}>
              <option value="">All vehicles</option>
              {vehicles.data?.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.registrationNo}
                </option>
              ))}
            </select>
          ) : null}
        </div>
      </div>

      {instructors.data && instructors.data.length === 0 ? (
        <p className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          No instructors yet. Add one under <strong>Instructors</strong> (the owner can be an instructor too) before booking lessons.
        </p>
      ) : null}

      {bookings.isError ? (
        <FormError messages={bookings.error instanceof ApiError ? bookings.error.messages : ["Could not load lessons."]} />
      ) : bookings.isPending ? (
        <Skeleton className="h-[32rem] w-full" />
      ) : (
        <>
          {/* Phones: one day at a time */}
          <div className="md:hidden">
            <div className="mb-3 flex gap-1 overflow-x-auto pb-1">
              {days.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDay(d)}
                  className={cn(
                    "shrink-0 rounded-lg border px-2.5 py-1.5 text-xs",
                    d === day && "border-primary bg-primary text-primary-foreground",
                    d === today && d !== day && "border-primary",
                  )}
                >
                  {formatDayLabel(d)}
                  <span className="ml-1 opacity-70">({(byDay.get(d) ?? []).filter((b) => b.status !== "CANCELLED").length})</span>
                </button>
              ))}
            </div>
            <ul className="grid gap-2">
              {(byDay.get(day) ?? []).map((b) => (
                <li key={b.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(b)}
                    className={cn("w-full rounded-lg border p-3 text-left text-sm", BOOKING_STATUS_STYLES[b.status])}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-semibold tabular-nums">
                        {formatTime(b.startAt, tz)}–{formatTime(b.endAt, tz)}
                      </span>
                      <BookingStatusPill status={b.status} />
                    </span>
                    <span className="block">{b.learner.nameWithInitials}</span>
                    <span className="block text-xs opacity-80">
                      {b.vehicleClass.code} · {b.vehicle?.registrationNo ?? "no vehicle"} · {fullName(b.instructor)}
                    </span>
                  </button>
                </li>
              ))}
              {(byDay.get(day) ?? []).length === 0 ? (
                <li className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No lessons this day.</li>
              ) : null}
            </ul>
            {canBook ? (
              <Button className="mt-3 w-full" variant="outline" onClick={() => setNewBooking({ date: day })}>
                <CalendarPlus /> Book on {formatDayLabel(day)}
              </Button>
            ) : null}
          </div>

          {/* Tablets and up: week grid */}
          <div className="hidden overflow-x-auto rounded-xl border md:block">
            <div className="grid min-w-[44rem]" style={{ gridTemplateColumns: `4rem repeat(${days.length}, minmax(0, 1fr))` }}>
              <div className="sticky top-0 z-10 border-b bg-background" />
              {days.map((d) => (
                <div
                  key={d}
                  className={cn(
                    "sticky top-0 z-10 border-b border-l bg-background px-2 py-2 text-center text-sm font-medium",
                    d === today && "text-primary",
                  )}
                >
                  {formatDayLabel(d)}
                </div>
              ))}

              <div className="relative">
                {rows.map((m) => (
                  <div key={m} className="border-b pr-2 text-right text-xs text-muted-foreground tabular-nums" style={{ height: step * PX }}>
                    {m % 60 === 0 ? formatMinute(m) : ""}
                  </div>
                ))}
              </div>

              {days.map((d) => {
                const dayBookings = byDay.get(d) ?? [];
                return (
                  <div key={d} className="relative border-l">
                    {rows.map((m) => {
                      const past = new Date(zonedToUtc(d, m, tz)).getTime() < now;
                      return (
                        <button
                          key={m}
                          type="button"
                          disabled={!canBook || past}
                          aria-label={`Book ${formatDayLabel(d)} at ${formatMinute(m)}`}
                          onClick={() => setNewBooking({ date: d, time: formatMinute(m) })}
                          className={cn(
                            "block w-full border-b transition-colors",
                            m % 60 !== 0 && "border-dashed",
                            past ? "bg-muted/30" : canBook && "hover:bg-primary/5",
                          )}
                          style={{ height: step * PX }}
                        />
                      );
                    })}
                    {dayBookings.map((b) => {
                      const start = utcToZoned(b.startAt, tz).minute;
                      const end = start + b.durationMinutes;
                      if (end <= openMinute || start >= closeMinute) return null;
                      const top = (Math.max(start, openMinute) - openMinute) * PX;
                      const height = (Math.min(end, closeMinute) - Math.max(start, openMinute)) * PX;
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => setSelected(b)}
                          title={`${formatTime(b.startAt, tz)} ${b.learner.nameWithInitials}`}
                          className={cn(
                            "absolute inset-x-1 overflow-hidden rounded-md border px-1.5 py-0.5 text-left text-xs leading-tight shadow-sm",
                            BOOKING_STATUS_STYLES[b.status],
                            b.status === "CANCELLED" && "opacity-60",
                          )}
                          style={{ top: top + 1, height: height - 2 }}
                        >
                          <span className="font-semibold tabular-nums">{formatTime(b.startAt, tz)}</span>{" "}
                          {b.learner.nameWithInitials}
                          <span className="block truncate opacity-80">
                            {b.vehicleClass.code} · {b.vehicle?.registrationNo ?? "no vehicle"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      {newBooking ? (
        <NewBookingDialog
          open
          onOpenChange={(o) => (o ? null : setNewBooking(null))}
          date={newBooking.date}
          time={newBooking.time}
        />
      ) : null}
      <BookingDetailsDialog key={selected?.id} booking={selected} onOpenChange={(o) => (o ? null : setSelected(null))} />
    </>
  );
}
