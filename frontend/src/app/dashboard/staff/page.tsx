"use client";

import Link from "next/link";
import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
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
import { StatusBadge } from "@/components/status-badge";
import { FormError } from "@/components/form-field";
import { useCan, useMe } from "@/hooks/use-me";
import { useRoles } from "@/hooks/use-roles";
import { api, ApiError, qs } from "@/lib/api";
import { formatDateTime, fullName } from "@/lib/format";
import type { Paginated, UserSummary } from "@/lib/types";
import { InviteDialog } from "./invite-dialog";

const selectClass =
  "h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";

export default function StaffPage() {
  return (
    <PermissionGate permission="user.read">
      <StaffList />
    </PermissionGate>
  );
}

function StaffList() {
  const can = useCan();
  const { data: me } = useMe();
  const roles = useRoles(can("role.read"));
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [role, setRole] = useState("");
  const [page, setPage] = useState(1);

  const users = useQuery({
    queryKey: ["users", { search, status, role, page }],
    queryFn: ({ signal }) =>
      api<Paginated<UserSummary>>(
        `/users${qs({ search, status, role, page, pageSize: 20 })}`,
        { signal },
      ),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <PageHeader
        title="Staff & users"
        description="Everyone who can sign in to manage the school."
        actions={can("user.manage") ? <InviteDialog /> : null}
      />

      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            placeholder="Search name, email or phone"
            aria-label="Search staff"
            className="pl-8"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <select
          aria-label="Filter by status"
          className={selectClass}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="INVITED">Invited</option>
          <option value="SUSPENDED">Suspended</option>
          <option value="DEACTIVATED">Deactivated</option>
        </select>
        {roles.data ? (
          <select
            aria-label="Filter by role"
            className={selectClass}
            value={role}
            onChange={(e) => {
              setRole(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All roles</option>
            {roles.data
              .filter((r) => r.key !== "learner")
              .map((r) => (
                <option key={r.key} value={r.key}>
                  {r.name}
                </option>
              ))}
          </select>
        ) : null}
      </div>

      {users.isError ? (
        <FormError
          messages={users.error instanceof ApiError ? users.error.messages : ["Could not load users."]}
        />
      ) : (
        <div className="rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead className="hidden md:table-cell">Roles</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden lg:table-cell">Last sign-in</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.isPending
                ? Array.from({ length: 5 }, (_, i) => (
                    <TableRow key={i}>
                      <TableCell colSpan={4}>
                        <Skeleton className="h-5 w-full" />
                      </TableCell>
                    </TableRow>
                  ))
                : users.data.items.map((user) => (
                    <TableRow key={user.id}>
                      <TableCell>
                        <Link
                          href={`/dashboard/staff/${user.id}`}
                          className="font-medium underline-offset-4 hover:underline"
                        >
                          {fullName(user)}
                        </Link>
                        <div className="text-xs text-muted-foreground">{user.email}</div>
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        {user.roles.map((r) => r.name).join(", ")}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={user.status} />
                      </TableCell>
                      <TableCell className="hidden text-muted-foreground lg:table-cell">
                        {formatDateTime(user.lastLoginAt, me?.school.timezone)}
                      </TableCell>
                    </TableRow>
                  ))}
              {users.data && users.data.items.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">
                    No users match these filters.
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </div>
      )}
      {users.data ? (
        <PaginationBar
          page={users.data.page}
          totalPages={users.data.totalPages}
          total={users.data.total}
          onPage={setPage}
        />
      ) : null}
    </>
  );
}
