"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/page-header";
import { FormError } from "@/components/form-field";
import { BookingDetailsDialog, BookingStatusPill } from "@/components/booking-details";
import { useMe } from "@/hooks/use-me";
import { useNow } from "@/hooks/use-now";
import { api, ApiError, qs } from "@/lib/api";
import { addDays, formatLongDate, formatTime, todayIn, utcToZoned, zonedToUtc, type Booking } from "@/lib/scheduling";
import { cn } from "@/lib/utils";

/** The signed-in instructor's lessons: the last 7 days (to mark attendance) and the next 14. */
export default function MyLessonsPage() {
  const { data: me } = useMe();
  const tz = me?.school.timezone ?? "Asia/Colombo";
  const today = todayIn(tz);
  const [selected, setSelected] = useState<Booking | null>(null);
  const now = useNow();
  const range = { from: zonedToUtc(addDays(today, -7), 0, tz), to: zonedToUtc(addDays(today, 15), 0, tz) };
  const lessons = useQuery({
    queryKey: ["bookings", "mine", range],
    queryFn: ({ signal }) => api<Booking[]>(`/bookings${qs({ ...range, instructorId: "me" })}`, { signal }),
    enabled: !!me?.instructorId,
  });

  if (!me) return null;
  if (!me.instructorId) {
    return <p className="text-sm text-muted-foreground">You don’t have an instructor profile.</p>;
  }

  const all = lessons.data ?? [];
  const toMark = all.filter((b) => b.status === "CONFIRMED" && new Date(b.startAt).getTime() <= now);
  const upcoming = all.filter((b) => b.status !== "CANCELLED" && new Date(b.startAt).getTime() > now);
  const byDay = new Map<string, Booking[]>();
  for (const b of upcoming) {
    const d = utcToZoned(b.startAt, tz).date;
    byDay.set(d, [...(byDay.get(d) ?? []), b]);
  }

  return (
    <>
      <PageHeader title="My lessons" description="Your driving lessons. Mark attendance after each lesson." />
      {lessons.isError ? (
        <FormError messages={lessons.error instanceof ApiError ? lessons.error.messages : ["Could not load lessons."]} />
      ) : lessons.isPending ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <section>
            <h2 className="mb-2 text-sm font-semibold">Needs attendance ({toMark.length})</h2>
            {toMark.length === 0 ? (
              <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">All caught up.</p>
            ) : (
              <LessonList lessons={toMark} tz={tz} showDate onSelect={setSelected} highlight />
            )}
          </section>
          <section>
            <h2 className="mb-2 text-sm font-semibold">Upcoming (next 2 weeks)</h2>
            {byDay.size === 0 ? (
              <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">No upcoming lessons.</p>
            ) : (
              <div className="grid gap-4">
                {[...byDay.entries()].map(([d, list]) => (
                  <div key={d}>
                    <p className={cn("mb-1 text-xs font-medium text-muted-foreground", d === today && "text-primary")}>
                      {d === today ? "Today · " : ""}
                      {formatLongDate(d)}
                    </p>
                    <LessonList lessons={list} tz={tz} onSelect={setSelected} />
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
      <BookingDetailsDialog key={selected?.id} booking={selected} onOpenChange={(o) => (o ? null : setSelected(null))} />
    </>
  );
}

function LessonList({
  lessons,
  tz,
  showDate,
  highlight,
  onSelect,
}: {
  lessons: Booking[];
  tz: string;
  showDate?: boolean;
  highlight?: boolean;
  onSelect: (b: Booking) => void;
}) {
  return (
    <ul className="grid gap-2">
      {lessons.map((b) => (
        <li key={b.id}>
          <button
            type="button"
            onClick={() => onSelect(b)}
            className={cn(
              "flex w-full items-center justify-between gap-3 rounded-lg border p-3 text-left text-sm hover:bg-muted/50",
              highlight && "border-amber-300 dark:border-amber-800",
            )}
          >
            <span>
              <span className="font-semibold tabular-nums">
                {showDate ? `${formatLongDate(utcToZoned(b.startAt, tz).date)} · ` : ""}
                {formatTime(b.startAt, tz)}–{formatTime(b.endAt, tz)}
              </span>
              <span className="block">{b.learner.nameWithInitials}</span>
              <span className="block text-xs text-muted-foreground">
                Class {b.vehicleClass.code} · {b.vehicle?.registrationNo ?? "no vehicle"}
                {b.location ? ` · ${b.location}` : ""}
              </span>
            </span>
            <BookingStatusPill status={b.status} />
          </button>
        </li>
      ))}
    </ul>
  );
}
