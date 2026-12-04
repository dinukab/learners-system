"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { NewBookingDialog } from "@/components/booking-dialog";
import { BookingDetailsDialog, BookingStatusPill } from "@/components/booking-details";
import { useCan, useMe } from "@/hooks/use-me";
import { api } from "@/lib/api";
import type { Learner } from "@/lib/learners";
import { formatLongDate, formatTime, fullName, utcToZoned, type Booking, type LearnerBookings } from "@/lib/scheduling";

/** A learner's driving lessons with totals (staff view). */
export function LearnerLessons({ learner }: { learner: Learner }) {
  const { data: me } = useMe();
  const can = useCan();
  const tz = me?.school.timezone ?? "Asia/Colombo";
  const [booking, setBooking] = useState(false);
  const [selected, setSelected] = useState<Booking | null>(null);
  const lessons = useQuery({
    queryKey: ["learner-bookings", learner.id],
    queryFn: ({ signal }) => api<LearnerBookings>(`/learners/${learner.id}/bookings`, { signal }),
    enabled: can("learner.read"),
  });
  const bookable = ["LEAD", "REGISTERED", "ACTIVE"].includes(learner.status);
  const s = lessons.data?.summary;

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
        <div>
          <CardTitle className="text-base">Driving lessons</CardTitle>
          {s ? (
            <CardDescription>
              {s.completedLessons} completed ({(s.completedMinutes / 60).toFixed(1)} h driven) · {s.upcomingLessons} upcoming
              {s.missedLessons ? ` · ${s.missedLessons} missed` : ""}
            </CardDescription>
          ) : null}
        </div>
        {can("booking.manage") && bookable ? (
          <Button size="sm" onClick={() => setBooking(true)}>
            <CalendarPlus /> Book lesson
          </Button>
        ) : null}
      </CardHeader>
      <CardContent>
        {lessons.isPending ? (
          <Skeleton className="h-20 w-full" />
        ) : lessons.data?.bookings.length ? (
          <ul className="grid gap-1.5">
            {lessons.data.bookings.slice(0, 15).map((b) => (
              <li key={b.id}>
                <button
                  type="button"
                  onClick={() => setSelected(b)}
                  className="flex w-full items-center justify-between gap-2 rounded-md border px-2.5 py-2 text-left text-sm hover:bg-muted/50"
                >
                  <span>
                    <span className="font-medium tabular-nums">
                      {formatLongDate(utcToZoned(b.startAt, tz).date)} · {formatTime(b.startAt, tz)}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      Class {b.vehicleClass.code} · {fullName(b.instructor)} · {b.vehicle?.registrationNo ?? "no vehicle"}
                    </span>
                  </span>
                  <BookingStatusPill status={b.status} />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No lessons yet.</p>
        )}
      </CardContent>
      {booking ? <NewBookingDialog open learner={learner} onOpenChange={(o) => (o ? null : setBooking(false))} /> : null}
      <BookingDetailsDialog key={selected?.id} booking={selected} onOpenChange={(o) => (o ? null : setSelected(null))} />
    </Card>
  );
}
