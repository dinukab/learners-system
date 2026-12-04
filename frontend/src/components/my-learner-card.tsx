"use client";

import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { BiLabel } from "@/components/bi-label";
import { LearnerStatusBadge } from "@/components/learner-status-badge";
import { api, ApiError } from "@/lib/api";
import { formatFormDate, type LabelKey, type Learner } from "@/lib/learners";

/** The signed-in learner's registration record (read-only). */
export function MyLearnerCard() {
  const learner = useQuery({
    queryKey: ["learner", "me"],
    queryFn: ({ signal }) => api<Learner>("/learners/me", { signal }),
    retry: false,
  });
  if (learner.isPending) return <Skeleton className="h-48 w-full" />;
  if (learner.isError) {
    if (learner.error instanceof ApiError && learner.error.status === 404) return null;
    return <p className="text-sm text-destructive">Could not load your registration details.</p>;
  }
  const l = learner.data;
  const rows: [LabelKey, string | null][] = [
    ["fullName", l.fullName],
    ["vehicleClasses", l.vehicleClasses.map((c) => `${c.code} (${c.name})`).join(", ")],
    ["dateOfBirth", formatFormDate(l.dateOfBirth)],
    ["nic", l.nic],
    ["mobile", l.mobile],
    ["telephone", l.telephone],
    ["personalAddress", l.personalAddress],
    ["district", l.district],
  ];
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          My registration <LearnerStatusBadge status={l.status} />
        </CardTitle>
        <CardDescription>
          Registration No <span className="font-mono">{l.registrationNo}</span> · registered {formatFormDate(l.registeredOn)}.
          Ask the office if anything is wrong.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="divide-y">
          {rows.map(([key, value]) => (
            <div key={key} className="grid gap-1 py-2 sm:grid-cols-[14rem_1fr] sm:gap-4">
              <dt className="text-sm text-muted-foreground">
                <BiLabel field={key} />
              </dt>
              <dd className="text-sm break-words whitespace-pre-line">{value || "—"}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}
