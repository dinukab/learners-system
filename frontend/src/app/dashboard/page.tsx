"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/page-header";
import { useCan, useMe } from "@/hooks/use-me";
import { api } from "@/lib/api";
import { EXAM_TYPE_LABELS, formatDay } from "@/lib/exams";
import { formatLkr } from "@/lib/finance";
import type { Dashboard } from "@/lib/reports";
import { formatTime } from "@/lib/scheduling";
import { STAFF_NAV } from "@/lib/nav";
import { cn } from "@/lib/utils";

export default function DashboardPage() {
  const { data: me } = useMe();
  const can = useCan();
  const dashboard = useQuery({
    queryKey: ["dashboard"],
    queryFn: ({ signal }) => api<Dashboard>("/dashboard", { signal }),
    enabled: can("dashboard.read"),
    refetchInterval: 5 * 60_000,
  });
  if (!me) return null;
  const d = dashboard.data;
  const tz = me.school.timezone;

  const shortcuts = STAFF_NAV.flatMap((s) => s.items).filter(
    (item) => item.href !== "/dashboard" && (!item.permission || can(item.permission)) && (!item.instructorOnly || me.instructorId),
  );

  return (
    <>
      <PageHeader title={`Welcome, ${me.user.firstName}`} description={`${me.school.name} · ${d ? formatDay(d.today) : ""}`} />

      {dashboard.isPending && can("dashboard.read") ? (
        <Skeleton className="mb-6 h-28 w-full" />
      ) : d ? (
        <>
          <dl className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {d.learners ? (
              <Kpi label="Learners in training" value={d.learners.inTraining} note={`${d.learners.newThisMonth} new this month`} href="/dashboard/learners" />
            ) : null}
            {d.lessons ? (
              <Kpi label="Lessons today" value={d.lessons.total} note={`${d.lessons.completed} done · ${d.lessons.remaining} still to come`} href="/dashboard/bookings" />
            ) : null}
            {d.finance ? (
              <Kpi
                label="Received today"
                value={formatLkr(d.finance.receivedTodayCents)}
                note={`${formatLkr(d.finance.receivedThisMonthCents)} this month`}
                href="/dashboard/payments"
              />
            ) : null}
            {d.finance ? (
              <Kpi
                label="Owed by learners"
                value={formatLkr(d.finance.outstandingCents)}
                note={`${d.finance.learnersOwing} ${d.finance.learnersOwing === 1 ? "learner" : "learners"}`}
                href="/dashboard/payments"
              />
            ) : d.fleet ? (
              <Kpi label="Vehicles available" value={`${d.fleet.available} / ${d.fleet.total}`} note={`${d.fleet.inMaintenance} in maintenance`} href="/dashboard/vehicles" />
            ) : null}
          </dl>

          <div className="mb-8 grid gap-6 lg:grid-cols-2">
            {d.lessons ? (
              <Panel title="Today’s lessons" href="/dashboard/bookings" linkLabel="Calendar">
                {d.lessons.list.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No lessons today.</p>
                ) : (
                  <ul className="divide-y text-sm">
                    {d.lessons.list.map((l) => (
                      <li key={l.id} className="flex items-center gap-3 py-2">
                        <span className="w-16 shrink-0 tabular-nums">{formatTime(l.startAt, tz)}</span>
                        <span className="min-w-0 flex-1">
                          <Link href={`/dashboard/learners/${l.learner.id}`} className="font-medium underline-offset-4 hover:underline">
                            {l.learner.nameWithInitials}
                          </Link>
                          <span className="block text-xs text-muted-foreground">
                            {l.instructor}
                            {l.vehicle ? ` · ${l.vehicle}` : ""}
                          </span>
                        </span>
                        <span
                          className={cn(
                            "text-xs",
                            l.status === "COMPLETED" && "text-emerald-700 dark:text-emerald-400",
                            l.status === "NO_SHOW" && "text-red-700 dark:text-red-400",
                          )}
                        >
                          {l.status === "COMPLETED" ? "Done" : l.status === "NO_SHOW" ? "No-show" : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            ) : null}

            {d.exams ? (
              <Panel title="Exams in the next 2 weeks" href="/dashboard/exams" linkLabel="All exams">
                {d.exams.resultsNeeded ? (
                  <p className="mb-2 flex items-center gap-1.5 rounded-md bg-amber-100 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                    <AlertTriangle className="size-4" aria-hidden />
                    {d.exams.resultsNeeded} past {d.exams.resultsNeeded === 1 ? "exam needs a result" : "exams need results"}
                  </p>
                ) : null}
                {d.exams.upcoming.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No exams coming up.</p>
                ) : (
                  <ul className="divide-y text-sm">
                    {d.exams.upcoming.map((e) => (
                      <li key={e.id} className="flex items-center gap-3 py-2">
                        <span className="w-24 shrink-0">{formatDay(e.examDate)}</span>
                        <span className="min-w-0 flex-1">
                          <Link href={`/dashboard/learners/${e.learner.id}`} className="font-medium underline-offset-4 hover:underline">
                            {e.learner.nameWithInitials}
                          </Link>
                          <span className="block text-xs text-muted-foreground">
                            {EXAM_TYPE_LABELS[e.type]}
                            {e.vehicleClass ? ` · ${e.vehicleClass.code}` : ""}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            ) : null}

            {d.fleet && d.finance ? (
              <Panel title="Vehicles" href="/dashboard/vehicles" linkLabel="Vehicles">
                <p className="text-sm">
                  {d.fleet.available} of {d.fleet.total} available · {d.fleet.inMaintenance} in maintenance
                </p>
                {d.fleet.documentWarnings ? (
                  <p className="mt-2 flex items-center gap-1.5 text-sm text-amber-700 dark:text-amber-300">
                    <AlertTriangle className="size-4" aria-hidden />
                    {d.fleet.documentWarnings} with documents expiring within 30 days
                  </p>
                ) : null}
              </Panel>
            ) : null}

            {d.learning ? (
              <Panel title="Online learning" href="/dashboard/courses" linkLabel="Courses">
                <p className="text-sm">
                  {d.learning.publishedCourses} published {d.learning.publishedCourses === 1 ? "course" : "courses"} ·{" "}
                  {d.learning.learnersStarted} learners started · {d.learning.courseCompletions} course completions
                </p>
              </Panel>
            ) : null}
          </div>
        </>
      ) : null}

      <h2 className="mb-3 text-sm font-medium text-muted-foreground">Go to</h2>
      <section aria-label="Shortcuts" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {shortcuts.map((item) => (
          <Link key={item.href} href={item.href} className="group rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <Card className="h-full py-3 transition-colors group-hover:bg-accent/50">
              <CardHeader className="px-4">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <item.icon className="size-4 text-primary" aria-hidden />
                  {item.label}
                  <ArrowRight className="ml-auto size-4 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
                </CardTitle>
              </CardHeader>
            </Card>
          </Link>
        ))}
      </section>
    </>
  );
}

function Kpi({ label, value, note, href }: { label: string; value: ReactNode; note: string; href: string }) {
  return (
    <Link href={href} className="rounded-xl border p-4 transition-colors hover:bg-muted/30 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd>
      <dd className="mt-0.5 text-xs text-muted-foreground">{note}</dd>
    </Link>
  );
}

function Panel({ title, href, linkLabel, children }: { title: string; href: string; linkLabel: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>
          <Link href={href} className="inline-flex items-center gap-1 text-sm underline-offset-4 hover:underline">
            {linkLabel} <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        </CardDescription>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}
