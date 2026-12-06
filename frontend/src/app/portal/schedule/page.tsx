"use client";

import { useQuery } from "@tanstack/react-query";
import { Car, MapPin, User } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/page-header";
import { BookingStatusPill } from "@/components/booking-details";
import { useMe } from "@/hooks/use-me";
import { useNow } from "@/hooks/use-now";
import { api, ApiError } from "@/lib/api";
import { formatLongDateIn, useI18n, type MessageKey } from "@/lib/i18n";
import {
  FEEDBACK_SKILLS,
  formatTime,
  fullName,
  utcToZoned,
  type Booking,
  type LearnerBookings,
} from "@/lib/scheduling";

/** The learner's own lessons: upcoming first, then history with feedback. */
export default function MySchedulePage() {
  const { data: me } = useMe();
  const { t } = useI18n();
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
    return <p className="text-sm text-muted-foreground">{t(missing ? "schedule.notLinked" : "schedule.loadError")}</p>;
  }
  const { bookings, summary } = lessons.data;
  const upcoming = bookings
    .filter((b) => (b.status === "CONFIRMED" || b.status === "REQUESTED") && new Date(b.endAt).getTime() > now)
    .reverse();
  const past = bookings.filter((b) => !upcoming.includes(b));

  return (
    <>
      <PageHeader
        title={t("nav.schedule")}
        description={t("schedule.summary", { n: summary.completedLessons, h: (summary.completedMinutes / 60).toFixed(1) })}
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <section>
          <h2 className="mb-2 text-sm font-semibold">{t("schedule.upcoming")}</h2>
          {upcoming.length === 0 ? (
            <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">{t("schedule.noneUpcoming")}</p>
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
          <h2 className="mb-2 text-sm font-semibold">{t("schedule.past")}</h2>
          {past.length === 0 ? (
            <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">{t("schedule.nothing")}</p>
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
  const { t, locale } = useI18n();
  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle className="flex items-start justify-between gap-2 text-sm">
          <span>
            <span className="block">{formatLongDateIn(utcToZoned(b.startAt, tz).date, locale)}</span>
            <span className="block text-base tabular-nums">
              {formatTime(b.startAt, tz)}–{formatTime(b.endAt, tz)}
            </span>
          </span>
          <BookingStatusPill status={b.status} />
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-1 text-sm text-muted-foreground">
        <p className="flex items-start gap-1.5">
          <User className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span>
            {t("lesson.class", { code: b.vehicleClass.code })} · {fullName(b.instructor)}
          </span>
        </p>
        {b.vehicle ? (
          <p className="flex items-start gap-1.5">
            <Car className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>
              {b.vehicle.registrationNo} ({b.vehicle.make} {b.vehicle.model})
            </span>
          </p>
        ) : null}
        {b.location ? (
          <p className="flex items-start gap-1.5">
            <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>{t("lesson.pickup", { place: b.location })}</span>
          </p>
        ) : null}
        {b.status === "CANCELLED" && b.cancelReason ? <p>{t("lesson.cancelled", { reason: b.cancelReason })}</p> : null}
        {b.attendance ? (
          <p>
            {t(`attendance.${b.attendance}`)}
            {b.attendance !== "ABSENT" && b.actualMinutes ? ` · ${t("lesson.minutes", { n: b.actualMinutes })}` : ""}
          </p>
        ) : null}
        {b.feedbackRatings ? (
          <div className="mt-1 rounded-md bg-muted/50 p-2 text-foreground">
            <p className="mb-1 text-xs font-medium text-muted-foreground">{t("lesson.feedback")}</p>
            <ul className="grid gap-1">
              {FEEDBACK_SKILLS.filter(([k]) => b.feedbackRatings?.[k]).map(([k]) => (
                <li key={k} className="flex items-center justify-between gap-2">
                  <span>{t(`skill.${k}` as MessageKey)}</span>
                  <span
                    className="shrink-0 text-amber-500"
                    role="img"
                    aria-label={t("lesson.stars", { n: b.feedbackRatings![k] })}
                  >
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
