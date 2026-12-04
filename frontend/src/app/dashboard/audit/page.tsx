"use client";

import { Fragment, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PageHeader } from "@/components/page-header";
import { PermissionGate } from "@/components/permission-gate";
import { PaginationBar } from "@/components/pagination-bar";
import { FormError } from "@/components/form-field";
import { useMe } from "@/hooks/use-me";
import { api, qs } from "@/lib/api";
import { formatDateTime, fullName, humanize } from "@/lib/format";
import type { AuditLogEntry, Paginated } from "@/lib/types";

const selectClass =
  "h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";

const ACTION_FILTERS = [
  ["", "All actions"],
  ["auth.", "Sign-ins & passwords"],
  ["user.", "User changes"],
  ["role.", "Role changes"],
  ["school.", "School settings"],
] as const;

export default function AuditPage() {
  return (
    <PermissionGate permission="audit.read">
      <AuditLog />
    </PermissionGate>
  );
}

function AuditLog() {
  const { data: me } = useMe();
  const [action, setAction] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState<string | null>(null);

  const logs = useQuery({
    queryKey: ["audit", { action, from, to, page }],
    queryFn: ({ signal }) =>
      api<Paginated<AuditLogEntry>>(
        `/audit-logs${qs({
          action,
          from: from ? new Date(`${from}T00:00:00`).toISOString() : undefined,
          to: to ? new Date(`${to}T23:59:59.999`).toISOString() : undefined,
          page,
          pageSize: 25,
        })}`,
        { signal },
      ),
    placeholderData: keepPreviousData,
  });

  const tz = me?.school.timezone;
  return (
    <>
      <PageHeader title="Audit log" description="Sensitive actions: who did what, when, and from where." />
      <div className="mb-4 flex flex-wrap items-end gap-2">
        <select
          aria-label="Filter by action"
          className={selectClass}
          value={action}
          onChange={(e) => {
            setAction(e.target.value);
            setPage(1);
          }}
        >
          {ACTION_FILTERS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <label className="grid gap-1 text-xs text-muted-foreground">
          From
          <Input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} className="w-40" />
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">
          To
          <Input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} className="w-40" />
        </label>
      </div>

      {logs.isError ? (
        <FormError messages={["Could not load the audit log."]} />
      ) : (
        <div className="rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-8" />
                <TableHead>When</TableHead>
                <TableHead>Action</TableHead>
                <TableHead className="hidden md:table-cell">By</TableHead>
                <TableHead className="hidden lg:table-cell">IP</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {logs.isPending
                ? Array.from({ length: 8 }, (_, i) => (
                    <TableRow key={i}>
                      <TableCell colSpan={5}>
                        <Skeleton className="h-5 w-full" />
                      </TableCell>
                    </TableRow>
                  ))
                : logs.data.items.map((entry) => {
                    const open = expanded === entry.id;
                    const hasDetails = entry.before != null || entry.after != null;
                    return (
                      <Fragment key={entry.id}>
                        <TableRow>
                          <TableCell>
                            {hasDetails ? (
                              <button
                                type="button"
                                aria-label={open ? "Hide details" : "Show details"}
                                aria-expanded={open}
                                onClick={() => setExpanded(open ? null : entry.id)}
                                className="rounded p-0.5 hover:bg-accent"
                              >
                                {open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                              </button>
                            ) : null}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-muted-foreground">
                            {formatDateTime(entry.createdAt, tz)}
                          </TableCell>
                          <TableCell>
                            {humanize(entry.action)}
                            <div className="text-xs text-muted-foreground">
                              {entry.entityType}
                              {entry.entityId ? ` · ${entry.entityId.slice(0, 8)}` : ""}
                            </div>
                          </TableCell>
                          <TableCell className="hidden md:table-cell">
                            {entry.actor ? fullName(entry.actor) : "System"}
                          </TableCell>
                          <TableCell className="hidden text-muted-foreground lg:table-cell">
                            {entry.ip ?? "—"}
                          </TableCell>
                        </TableRow>
                        {open ? (
                          <TableRow>
                            <TableCell />
                            <TableCell colSpan={4}>
                              <div className="grid gap-3 md:grid-cols-2">
                                <JsonBlock label="Before" value={entry.before} />
                                <JsonBlock label="After" value={entry.after} />
                              </div>
                            </TableCell>
                          </TableRow>
                        ) : null}
                      </Fragment>
                    );
                  })}
              {logs.data && logs.data.items.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                    Nothing recorded for these filters.
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </div>
      )}
      {logs.data ? (
        <PaginationBar
          page={logs.data.page}
          totalPages={logs.data.totalPages}
          total={logs.data.total}
          onPage={setPage}
        />
      ) : null}
    </>
  );
}

function JsonBlock({ label, value }: { label: string; value: unknown }) {
  return (
    <div className="min-w-0">
      <div className="mb-1 text-xs font-medium text-muted-foreground">{label}</div>
      <pre className="max-h-60 overflow-auto rounded-md bg-muted p-2 text-xs whitespace-pre-wrap">
        {value == null ? "—" : JSON.stringify(value, null, 2)}
      </pre>
    </div>
  );
}
