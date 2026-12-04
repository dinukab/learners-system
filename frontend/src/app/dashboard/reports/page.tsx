"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { BarChart } from "@/components/bar-chart";
import { PageHeader } from "@/components/page-header";
import { PermissionGate } from "@/components/permission-gate";
import { FormError, FormField } from "@/components/form-field";
import { useCan, useMe } from "@/hooks/use-me";
import { api, qs } from "@/lib/api";
import { downloadCsv, rupees } from "@/lib/csv";
import { EXAM_TYPE_LABELS, formatDay } from "@/lib/exams";
import { formatLkr } from "@/lib/finance";
import { LEARNER_STATUS_LABELS } from "@/lib/learners";
import {
  bucket,
  monthLabel,
  type ExamsReport,
  type FinanceReport,
  type InstructorsReport,
  type LearnersReport,
  type LearningReport,
  type LessonsReport,
  type VehiclesReport,
} from "@/lib/reports";
import { addDays, todayIn } from "@/lib/scheduling";
import { VEHICLE_STATUS_LABELS } from "@/lib/scheduling";
import { cn } from "@/lib/utils";

type Tab = "lessons" | "instructors" | "vehicles" | "learners" | "exams" | "learning" | "money";

export default function ReportsPage() {
  return (
    <PermissionGate permission="report.read">
      <Reports />
    </PermissionGate>
  );
}

function Reports() {
  const can = useCan();
  const { data: me } = useMe();
  const today = todayIn(me?.school.timezone ?? "Asia/Colombo");
  const [tab, setTab] = useState<Tab>("lessons");
  const [from, setFrom] = useState(`${today.slice(0, 8)}01`);
  const [to, setTo] = useState(today);
  const range = from && to && from <= to ? { from, to } : null;

  const tabs: [Tab, string][] = [
    ["lessons", "Lessons"],
    ["instructors", "Instructors"],
    ["vehicles", "Vehicles"],
    ["learners", "Registrations"],
    ["exams", "Exams"],
    ["learning", "Online learning"],
    ...(can("report.finance") ? [["money", "Money"] as [Tab, string]] : []),
  ];
  const presets: [string, string, string][] = [
    ["This month", `${today.slice(0, 8)}01`, today],
    ["Last 30 days", addDays(today, -29), today],
    ["Last 3 months", addDays(today, -89), today],
    ["This year", `${today.slice(0, 4)}-01-01`, today],
  ];

  return (
    <>
      <PageHeader title="Reports" description="Numbers for a date range. Every table can be downloaded for Excel." />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <FormField label="From" name="from" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="w-40" />
        <FormField label="To" name="to" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="w-40" />
        {presets.map(([label, f, t]) => (
          <Button
            key={label}
            variant="outline"
            size="sm"
            className={cn(from === f && to === t && "border-primary bg-primary/5")}
            onClick={() => {
              setFrom(f);
              setTo(t);
            }}
          >
            {label}
          </Button>
        ))}
      </div>
      <div role="tablist" aria-label="Reports" className="mb-4 flex gap-1 overflow-x-auto rounded-lg border p-0.5">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={cn(
              "shrink-0 rounded-md px-3 py-1.5 text-sm whitespace-nowrap",
              tab === key ? "bg-primary text-primary-foreground" : "hover:bg-accent",
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {!range ? (
        <FormError messages={["Choose a start date on or before the end date."]} />
      ) : tab === "lessons" ? (
        <LessonsTab {...range} />
      ) : tab === "instructors" ? (
        <InstructorsTab {...range} />
      ) : tab === "vehicles" ? (
        <VehiclesTab {...range} />
      ) : tab === "learners" ? (
        <LearnersTab {...range} />
      ) : tab === "exams" ? (
        <ExamsTab {...range} />
      ) : tab === "learning" ? (
        <LearningTab />
      ) : (
        <MoneyTab {...range} />
      )}
    </>
  );
}

// ─── Shared pieces ───────────────────────────────────────────────────────────

function useReport<T>(path: string, range?: { from: string; to: string }) {
  return useQuery({
    queryKey: ["report", path, range?.from, range?.to],
    queryFn: ({ signal }) => api<T>(`/reports/${path}${range ? qs(range) : ""}`, { signal }),
  });
}

function Loading<T>({ q, children }: { q: { isPending: boolean; isError: boolean; error: Error | null; data?: T }; children: (data: T) => ReactNode }) {
  if (q.isPending) return <Skeleton className="h-64 w-full" />;
  if (q.isError || q.data === undefined) return <FormError messages={[q.error?.message ?? "Could not load the report."]} />;
  return <>{children(q.data)}</>;
}

function Tiles({ items }: { items: [string, string][] }) {
  return (
    <dl className="mb-4 grid grid-cols-2 gap-2 text-sm md:grid-cols-4">
      {items.map(([label, value]) => (
        <div key={label} className="rounded-lg border p-3">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="text-lg font-semibold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Section({ title, onDownload, children }: { title: string; onDownload?: () => void; children: ReactNode }) {
  return (
    <Card className="mb-4">
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="text-base">{title}</CardTitle>
        {onDownload ? (
          <Button size="sm" variant="outline" onClick={onDownload}>
            <Download /> CSV
          </Button>
        ) : null}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function DataTable({ head, rows, align }: { head: string[]; rows: ReactNode[][]; align?: ("left" | "right")[] }) {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            {head.map((h, i) => (
              <TableHead key={h} className={cn(align?.[i] === "right" && "text-right")}>
                {h}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r, ri) => (
            <TableRow key={ri}>
              {r.map((c, ci) => (
                <TableCell key={ci} className={cn(align?.[ci] === "right" && "text-right tabular-nums")}>
                  {c}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

const hours = (minutes: number) => `${(minutes / 60).toFixed(1)} h`;
const percent = (v: number | null) => (v == null ? "—" : `${v}%`);
const file = (name: string, from?: string, to?: string) => `${name}${from ? `_${from}_to_${to}` : ""}.csv`;

// ─── Tabs ────────────────────────────────────────────────────────────────────

function LessonsTab({ from, to }: { from: string; to: string }) {
  const q = useReport<LessonsReport>("lessons", { from, to });
  return (
    <Loading q={q}>
      {(r) => {
        const active = r.perDay.filter((d) => d.booked || d.cancelled);
        return (
          <>
            <Tiles
              items={[
                ["Lessons booked", String(r.totals.booked)],
                ["Completed", `${r.totals.completed} (${hours(r.totals.minutes)})`],
                ["No-shows", `${r.totals.noShow} · ${percent(r.totals.noShowRate)}`],
                ["Cancelled", `${r.totals.cancelled} · ${percent(r.totals.cancellationRate)}`],
              ]}
            />
            <Section
              title="Lessons per day"
              onDownload={() =>
                downloadCsv(
                  file("lessons", from, to),
                  ["Date", "Booked", "Completed", "No-show", "Cancelled", "Minutes driven"],
                  r.perDay.map((d) => [d.date, d.booked, d.completed, d.noShow, d.cancelled, d.minutes]),
                )
              }
            >
              <BarChart
                title="Lessons booked (not cancelled)"
                bars={bucket(r.perDay, (d) => d.booked).map((b) => ({ ...b, display: `${b.value} ${b.value === 1 ? "lesson" : "lessons"}` }))}
              />
              {active.length ? (
                <div className="mt-4">
                  <DataTable
                    head={["Date", "Booked", "Completed", "No-show", "Cancelled", "Driven"]}
                    align={["left", "right", "right", "right", "right", "right"]}
                    rows={active.map((d) => [formatDay(d.date), d.booked, d.completed, d.noShow, d.cancelled, hours(d.minutes)])}
                  />
                </div>
              ) : null}
            </Section>
          </>
        );
      }}
    </Loading>
  );
}

function InstructorsTab({ from, to }: { from: string; to: string }) {
  const q = useReport<InstructorsReport>("instructors", { from, to });
  return (
    <Loading q={q}>
      {(r) => (
        <Section
          title="Instructor workload"
          onDownload={() =>
            downloadCsv(
              file("instructors", from, to),
              ["Instructor", "Completed", "Hours driven", "No-shows", "Cancelled", "Upcoming", "Attendance not recorded", "Learners", "Average rating (1-5)"],
              r.instructors.map((i) => [i.name, i.completed, (i.minutes / 60).toFixed(1), i.noShow, i.cancelled, i.upcoming, i.notRecorded, i.learners, i.averageRating]),
            )
          }
        >
          {r.instructors.length === 0 ? (
            <p className="text-sm text-muted-foreground">No instructors yet.</p>
          ) : (
            <DataTable
              head={["Instructor", "Completed", "Driven", "No-shows", "Cancelled", "Not recorded", "Learners", "Avg rating"]}
              align={["left", "right", "right", "right", "right", "right", "right", "right"]}
              rows={r.instructors.map((i) => [
                <Link key="n" href={`/dashboard/instructors/${i.instructorId}`} className="font-medium underline-offset-4 hover:underline">
                  {i.name}
                </Link>,
                i.completed,
                hours(i.minutes),
                i.noShow,
                i.cancelled,
                i.notRecorded ? <span className="text-amber-700 dark:text-amber-300">{i.notRecorded}</span> : 0,
                i.learners,
                i.averageRating == null ? "—" : `${i.averageRating} / 5`,
              ])}
            />
          )}
          <p className="mt-2 text-xs text-muted-foreground">
            “Not recorded” are past lessons with no attendance yet. Ratings are the average of the skill scores the instructor gave.
          </p>
        </Section>
      )}
    </Loading>
  );
}

function VehiclesTab({ from, to }: { from: string; to: string }) {
  const q = useReport<VehiclesReport>("vehicles", { from, to });
  return (
    <Loading q={q}>
      {(r) => (
        <Section
          title="Vehicle use and costs"
          onDownload={() =>
            downloadCsv(
              file("vehicles", from, to),
              ["Registration", "Vehicle", "Class", "Status", "Lessons", "Hours used", "Maintenance jobs", "Maintenance cost (Rs)", "Next expiry", "Expiry date"],
              r.vehicles.map((v) => [v.registrationNo, v.name, v.vehicleClass, v.status, v.lessons, (v.minutes / 60).toFixed(1), v.maintenanceCount, rupees(v.maintenanceCostCents), v.nextExpiry?.kind, v.nextExpiry?.date]),
            )
          }
        >
          {r.vehicles.length === 0 ? (
            <p className="text-sm text-muted-foreground">No vehicles yet.</p>
          ) : (
            <DataTable
              head={["Vehicle", "Status", "Lessons", "Used", "Maintenance", "Next expiry"]}
              align={["left", "left", "right", "right", "right", "left"]}
              rows={r.vehicles.map((v) => [
                <span key="v">
                  <Link href={`/dashboard/vehicles/${v.vehicleId}`} className="font-mono font-medium underline-offset-4 hover:underline">
                    {v.registrationNo}
                  </Link>
                  <span className="block text-xs text-muted-foreground">
                    {v.name} · {v.vehicleClass}
                  </span>
                </span>,
                VEHICLE_STATUS_LABELS[v.status as keyof typeof VEHICLE_STATUS_LABELS] ?? v.status,
                v.lessons,
                hours(v.minutes),
                v.maintenanceCount ? `${formatLkr(v.maintenanceCostCents)} (${v.maintenanceCount})` : "—",
                v.nextExpiry ? `${v.nextExpiry.kind}: ${formatDay(v.nextExpiry.date)}` : "—",
              ])}
            />
          )}
        </Section>
      )}
    </Loading>
  );
}

function LearnersTab({ from, to }: { from: string; to: string }) {
  const q = useReport<LearnersReport>("learners", { from, to });
  return (
    <Loading q={q}>
      {(r) => (
        <>
          <Tiles
            items={[
              ["Registered", String(r.total)],
              ["Now in training", String((r.byStatus.REGISTERED ?? 0) + (r.byStatus.ACTIVE ?? 0))],
              ["Completed", String(r.byStatus.COMPLETED ?? 0)],
              ["Withdrawn", String(r.byStatus.WITHDRAWN ?? 0)],
            ]}
          />
          <Section
            title="Registrations per month"
            onDownload={() => downloadCsv(file("registrations", from, to), ["Month", "Registrations"], r.perMonth.map((m) => [m.month, m.count]))}
          >
            <BarChart
              title="Learners registered"
              bars={r.perMonth.map((m) => ({ key: m.month, label: monthLabel(m.month), value: m.count, display: `${m.count} learners` }))}
            />
            <p className="mt-2 text-xs text-muted-foreground">Status counts are for learners registered in these dates, as they are today.</p>
          </Section>
          <div className="grid gap-4 md:grid-cols-2">
            <Section
              title="By vehicle class"
              onDownload={() => downloadCsv(file("registrations_by_class", from, to), ["Class", "Name", "Learners"], r.byClass.map((c) => [c.code, c.name, c.count]))}
            >
              <DataTable head={["Class", "Learners"]} align={["left", "right"]} rows={r.byClass.map((c) => [`${c.code} · ${c.name}`, c.count])} />
            </Section>
            <Section
              title="By district"
              onDownload={() => downloadCsv(file("registrations_by_district", from, to), ["District", "Learners"], r.byDistrict.map((d) => [d.district, d.count]))}
            >
              <DataTable head={["District", "Learners"]} align={["left", "right"]} rows={r.byDistrict.map((d) => [d.district, d.count])} />
            </Section>
          </div>
          <Section title="By status">
            <DataTable
              head={["Status", "Learners"]}
              align={["left", "right"]}
              rows={Object.entries(r.byStatus).map(([s, c]) => [LEARNER_STATUS_LABELS[s as keyof typeof LEARNER_STATUS_LABELS] ?? s, c])}
            />
          </Section>
        </>
      )}
    </Loading>
  );
}

function ExamsTab({ from, to }: { from: string; to: string }) {
  const q = useReport<ExamsReport>("exams", { from, to });
  return (
    <Loading q={q}>
      {(r) => (
        <Section
          title="Exam results"
          onDownload={() =>
            downloadCsv(
              file("exams", from, to),
              ["Exam", "Sat", "Passed", "Failed", "Absent", "Pass rate %", "First-attempt pass rate %", "Repeat attempts", "Still scheduled", "Learners"],
              r.byType.map((t) => [EXAM_TYPE_LABELS[t.type], t.sat, t.passed, t.failed, t.absent, t.passRate, t.firstAttemptPassRate, t.repeats, t.scheduled, t.learners]),
            )
          }
        >
          <DataTable
            head={["Exam", "Sat", "Passed", "Failed", "Absent", "Pass rate", "1st attempt", "Repeats", "Scheduled"]}
            align={["left", "right", "right", "right", "right", "right", "right", "right", "right"]}
            rows={r.byType.map((t) => [
              EXAM_TYPE_LABELS[t.type],
              t.sat,
              t.passed,
              t.failed,
              t.absent,
              percent(t.passRate),
              percent(t.firstAttemptPassRate),
              t.repeats,
              t.scheduled,
            ])}
          />
          <p className="mt-2 text-xs text-muted-foreground">By exam date. Pass rate counts only exams sat (passed or failed), not absences.</p>
        </Section>
      )}
    </Loading>
  );
}

function LearningTab() {
  const q = useReport<LearningReport>("learning");
  return (
    <Loading q={q}>
      {(r) => (
        <Section
          title="Online courses (all time)"
          onDownload={() =>
            downloadCsv(
              "online_learning.csv",
              ["Course", "Videos", "Learners who can watch", "Started", "Finished", "Not started", "Average progress %"],
              r.courses.map((c) => [c.title, c.videos, c.eligible, c.started, c.finished, c.notStarted, c.averagePercent]),
            )
          }
        >
          {r.courses.length === 0 ? (
            <p className="text-sm text-muted-foreground">No published courses.</p>
          ) : (
            <DataTable
              head={["Course", "Can watch", "Started", "Finished", "Not started", "Avg progress"]}
              align={["left", "right", "right", "right", "right", "right"]}
              rows={r.courses.map((c) => [
                <Link key="c" href={`/dashboard/courses/${c.courseId}`} className="font-medium underline-offset-4 hover:underline">
                  {c.title}
                </Link>,
                c.eligible,
                c.started,
                c.finished,
                c.notStarted,
                percent(c.averagePercent),
              ])}
            />
          )}
          <p className="mt-2 text-xs text-muted-foreground">Only learners with a portal account can watch. Not affected by the dates above.</p>
        </Section>
      )}
    </Loading>
  );
}

function MoneyTab({ from, to }: { from: string; to: string }) {
  const q = useReport<FinanceReport>("finance", { from, to });
  return (
    <Loading q={q}>
      {(r) => {
        const active = r.perDay.filter((d) => d.receipts || d.refundedCents || d.voidedCents);
        return (
          <>
            <Tiles
              items={[
                ["Net received", formatLkr(r.totals.netCents)],
                ["Cash", formatLkr(r.totals.cashCents)],
                ["Bank transfer / deposit", formatLkr(r.totals.bankCents)],
                ["Owed by learners now", `${formatLkr(r.outstanding.outstandingCents)} (${r.outstanding.learnersOwing})`],
              ]}
            />
            <Section
              title="Money received"
              onDownload={() =>
                downloadCsv(
                  file("collections", from, to),
                  ["Date", "Receipts", "Cash (Rs)", "Bank (Rs)", "Refunded (Rs)", "Voided (Rs)", "Net (Rs)"],
                  r.perDay.map((d) => [d.date, d.receipts, rupees(d.cashCents), rupees(d.bankCents), rupees(d.refundedCents), rupees(d.voidedCents), rupees(d.netCents)]),
                )
              }
            >
              <BarChart
                title="Net received"
                bars={bucket(r.perDay, (d) => d.netCents).map((b) => ({ ...b, value: Math.max(0, b.value), display: formatLkr(b.value) }))}
              />
              <p className="mt-2 text-xs text-muted-foreground">
                Fees added in these dates: {formatLkr(r.totals.chargedCents)} ({r.totals.charges}). Refunds {formatLkr(r.totals.refundedCents)}, voided{" "}
                {formatLkr(r.totals.voidedCents)}.
              </p>
              {active.length ? (
                <div className="mt-4">
                  <DataTable
                    head={["Date", "Receipts", "Cash", "Bank", "Refunds / voids", "Net"]}
                    align={["left", "right", "right", "right", "right", "right"]}
                    rows={active.map((d) => [
                      formatDay(d.date),
                      d.receipts,
                      formatLkr(d.cashCents),
                      formatLkr(d.bankCents),
                      formatLkr(d.refundedCents + d.voidedCents),
                      formatLkr(d.netCents),
                    ])}
                  />
                </div>
              ) : null}
            </Section>
          </>
        );
      }}
    </Loading>
  );
}
