"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatDateTime, fullName } from "@/lib/format";
import { ROLE_LABELS } from "@/lib/nav";
import type { Me } from "@/lib/types";

export function ProfileCard({ me }: { me: Me }) {
  const rows: [string, React.ReactNode][] = [
    ["Name", fullName(me.user)],
    ["Email", me.user.email ?? "—"],
    ["Phone", me.user.phone ?? "—"],
    [
      "Roles",
      <span key="roles" className="flex flex-wrap gap-1">
        {me.user.roles.map((r) => (
          <Badge key={r} variant="outline">
            {ROLE_LABELS[r] ?? r}
          </Badge>
        ))}
      </span>,
    ],
    ["Last sign-in", formatDateTime(me.user.lastLoginAt, me.school.timezone)],
  ];
  return (
    <Card className="max-w-md">
      <CardHeader>
        <CardTitle>Profile</CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-[8rem_1fr] gap-x-4 gap-y-2 text-sm">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="min-w-0 break-words">{value}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}
