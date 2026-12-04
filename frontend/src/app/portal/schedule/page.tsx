"use client";

import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/page-header";
import { BookingStatusPill } from "@/components/booking-details";
import { useMe } from "@/hooks/use-me";
import { useNow } from "@/hooks/use-now";
import { api, ApiError } from "@/lib/api";
import {
  ATTENDANCE_LABELS,
  FEEDBACK_SKILLS,
  formatLongDate,
  formatTime,
  fullName,
  utcToZoned,
  type Booking,
  type LearnerBookings,
} from "@/lib/scheduling";

/** The learner's own lessons: upcoming first, then history with feedback. */
export default function MySchedulePage() {
  const { data: me } = useMe();
  const tz = me?.school.timezone ?? "Asia/Colombo";
  const now = useNow();
  const lessons = useQuery({
    queryKey: ["learner-bookings", "me"],
    queryFn: ({ signal }) => api<LearnerBookings>("/me/bookings", { signal }),
    retry: false,
  });

  if (lessons.isPending) return <Skeleton className="h-64 w-full" />;
  if (lessons.isError) {
    const missing = lessons.error instanceof ApiError && lessons.error.status === 404;
    return (
      <p className="text-sm text-muted-foreground">
        {missing ? "Your account isn’t linked to a learner record yet. Please contact the office." : "Could not load your lessons."}
      </p>
    );
  }
  const { bookings, summary } = lessons.data;
  const upcoming = bookings
    .filter((b) => (b.status === "CONFIRMED" || b.status === "REQUESTED") && new Date(b.endAt).getTime() > now)
    .reverse();
  const past = bookings.filter((b) => !upcoming.includes(b));

  return (
    <>
      <PageHeader
        title="My schedule"
        description={`${summary.completedLessons} lessons completed · ${(summary.completedMinutes / 60).toFixed(1)} hours driven`}
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <section>
          <h2 className="mb-2 text-sm font-semibold">Upcoming lessons</h2>
          {upcoming.length === 0 ? (
            <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
              No lessons booked. Contact the office to book one.
            </p>
          ) : (
            <ul className="grid gap-2">
              {upcoming.map((b) => (
                <li key={b.id}>
                  <LessonCard booking={b} tz={tz} />
                </li>
              ))}
            </ul>
          )}
        </section>
        <section>
          <h2 className="mb-2 text-sm font-semibold">Past lessons</h2>
          {past.length === 0 ? (
            <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">Nothing yet.</p>
          ) : (
            <ul className="grid gap-2">
              {past.map((b) => (
                <li key={b.id}>
                  <LessonCard booking={b} tz={tz} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

function LessonCard({ booking: b, tz }: { booking: Booking; tz: string }) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="tabular-nums">
            {formatLongDate(utcToZoned(b.startAt, tz).date)} · {formatTime(b.startAt, tz)}–{formatTime(b.endAt, tz)}
          </span>
          <BookingStatusPill status={b.status} />
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-1 text-sm text-muted-foreground">
        <p>
          Class {b.vehicleClass.code} · {fullName(b.instructor)}
          {b.vehicle ? ` · ${b.vehicle.registrationNo} (${b.vehicle.make} ${b.vehicle.model})` : ""}
        </p>
        {b.location ? <p>Pick-up: {b.location}</p> : null}
        {b.status === "CANCELLED" && b.cancelReason ? <p>Cancelled: {b.cancelReason}</p> : null}
        {b.attendance ? (
          <p>
            {ATTENDANCE_LABELS[b.attendance]}
            {b.attendance !== "ABSENT" && b.actualMinutes ? ` · ${b.actualMinutes} min` : ""}
          </p>
        ) : null}
        {b.feedbackRatings ? (
          <div className="mt-1 rounded-md bg-muted/50 p-2 text-foreground">
            <p className="mb-1 text-xs font-medium text-muted-foreground">Instructor feedback</p>
            <ul className="grid gap-0.5">
              {FEEDBACK_SKILLS.filter(([k]) => b.feedbackRatings?.[k]).map(([k, label]) => (
                <li key={k} className="flex justify-between gap-2">
                  <span>{label}</span>
                  <span className="text-amber-500" aria-label={`${b.feedbackRatings![k]} out of 5`}>
                    {"★".repeat(b.feedbackRatings![k])}
                    <span className="text-muted-foreground/40">{"★".repeat(5 - b.feedbackRatings![k])}</span>
                  </span>
                </li>
              ))}
            </ul>
            {b.feedbackNotes ? <p className="mt-1">{b.feedbackNotes}</p> : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
