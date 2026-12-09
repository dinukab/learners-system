"use client";

import Link from "next/link";
import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Search, UserPlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/page-header";
import { PermissionGate } from "@/components/permission-gate";
import { PaginationBar } from "@/components/pagination-bar";
import { LearnerStatusBadge } from "@/components/learner-status-badge";
import { FormError } from "@/components/form-field";
import { useCan } from "@/hooks/use-me";
import { useVehicleClasses } from "@/hooks/use-vehicle-classes";
import { api, ApiError, qs } from "@/lib/api";
import { DISTRICTS, LEARNER_STATUS_LABELS, formatFormDate, type Learner, type LearnerStatus } from "@/lib/learners";
import type { Paginated } from "@/lib/types";

const selectClass =
  "h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";

export default function LearnersPage() {
  return (
    <PermissionGate permission="learner.read">
      <LearnerList />
    </PermissionGate>
  );
}

function LearnerList() {
  const can = useCan();
  const classes = useVehicleClasses();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [vehicleClass, setVehicleClass] = useState("");
  const [district, setDistrict] = useState("");
  const [registeredFrom, setRegisteredFrom] = useState("");
  const [registeredTo, setRegisteredTo] = useState("");
  const [page, setPage] = useState(1);
  const filter = (set: (v: string) => void) => (value: string) => {
    set(value);
    setPage(1);
  };

  const learners = useQuery({
    queryKey: ["learners", { search, status, vehicleClass, district, registeredFrom, registeredTo, page }],
    queryFn: ({ signal }) =>
      api<Paginated<Learner>>(
        `/learners${qs({ search, status, vehicleClass, district, registeredFrom, registeredTo, page, pageSize: 20 })}`,
        { signal },
      ),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader
        title="Learners"
        description="Everyone registered at the school."
        actions={
          can("learner.create") ? (
            <Button render={<Link href="/dashboard/learners/new" />}>
              <UserPlus /> Register learner
            </Button>
          ) : null
        }
      />

      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            placeholder="Reg. no, name, phone or NIC"
            aria-label="Search learners"
            className="pl-8"
            value={search}
            onChange={(e) => filter(setSearch)(e.target.value)}
          />
        </div>
        <select aria-label="Filter by status" className={selectClass} value={status} onChange={(e) => filter(setStatus)(e.target.value)}>
          <option value="">All statuses</option>
          {(Object.keys(LEARNER_STATUS_LABELS) as LearnerStatus[]).map((s) => (
            <option key={s} value={s}>
              {LEARNER_STATUS_LABELS[s]}
            </option>
          ))}
        </select>
        <select aria-label="Filter by vehicle class" className={selectClass} value={vehicleClass} onChange={(e) => filter(setVehicleClass)(e.target.value)}>
          <option value="">All classes</option>
          {classes.data?.map((c) => (
            <option key={c.code} value={c.code}>
              {c.code} — {c.name}
            </option>
          ))}
        </select>
        <select aria-label="Filter by district" className={selectClass} value={district} onChange={(e) => filter(setDistrict)(e.target.value)}>
          <option value="">All districts</option>
          {DISTRICTS.map(([en]) => (
            <option key={en} value={en}>
              {en}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <span>Registered</span>
          <Input
            type="date"
            aria-label="Registered from"
            className="h-8 w-auto"
            value={registeredFrom}
            max={registeredTo || undefined}
            onChange={(e) => filter(setRegisteredFrom)(e.target.value)}
          />
          <span>to</span>
          <Input
            type="date"
            aria-label="Registered to"
            className="h-8 w-auto"
            value={registeredTo}
            min={registeredFrom || undefined}
            onChange={(e) => filter(setRegisteredTo)(e.target.value)}
          />
          {registeredFrom || registeredTo ? (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Clear date filter"
              onClick={() => {
                setRegisteredFrom("");
                setRegisteredTo("");
                setPage(1);
              }}
            >
              <X />
            </Button>
          ) : null}
        </div>
      </div>

      {learners.isError ? (
        <FormError messages={learners.error instanceof ApiError ? learners.error.messages : ["Could not load learners."]} />
      ) : (
        <div className="rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-28">Reg. No</TableHead>
                <TableHead>Name</TableHead>
                <TableHead className="hidden md:table-cell">Classes</TableHead>
                <TableHead className="hidden lg:table-cell">Mobile</TableHead>
                <TableHead className="hidden lg:table-cell">Registered</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {learners.isPending
                ? Array.from({ length: 5 }, (_, i) => (
                    <TableRow key={i}>
                      <TableCell colSpan={6}>
                        <Skeleton className="h-5 w-full" />
                      </TableCell>
                    </TableRow>
                  ))
                : learners.data.items.map((l) => (
                    <TableRow key={l.id}>
                      <TableCell className="font-mono text-sm tabular-nums">{l.registrationNo}</TableCell>
                      <TableCell>
                        <Link href={`/dashboard/learners/${l.id}`} className="font-medium underline-offset-4 hover:underline">
                          {l.nameWithInitials}
                        </Link>
                        <div className="max-w-xs truncate text-xs text-muted-foreground">{l.fullName}</div>
                      </TableCell>
                      <TableCell className="hidden md:table-cell">{l.vehicleClasses.map((c) => c.code).join(", ")}</TableCell>
                      <TableCell className="hidden tabular-nums lg:table-cell">{l.mobile ?? l.telephone ?? "—"}</TableCell>
                      <TableCell className="hidden text-muted-foreground tabular-nums lg:table-cell">{formatFormDate(l.registeredOn)}</TableCell>
                      <TableCell>
                        <LearnerStatusBadge status={l.status} />
                      </TableCell>
                    </TableRow>
                  ))}
              {learners.data && learners.data.items.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                    {search || status || vehicleClass || district || registeredFrom || registeredTo ? "No learners match these filters." : "No learners registered yet."}
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </div>
      )}
      {learners.data ? (
        <PaginationBar page={learners.data.page} totalPages={learners.data.totalPages} total={learners.data.total} onPage={setPage} />
      ) : null}
    </>
  );
}
