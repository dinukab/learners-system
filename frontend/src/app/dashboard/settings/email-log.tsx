"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { FormError } from "@/components/form-field";
import { useMe } from "@/hooks/use-me";
import { api, qs } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

type Status = "PENDING" | "SENT" | "FAILED";
interface EmailRow {
  id: string;
  to: string;
  subject: string;
  status: Status;
  attempts: number;
  lastError: string | null;
  nextAttemptAt: string;
  sentAt: string | null;
  createdAt: string;
}
interface EmailLogData {
  counts: Partial<Record<Status, number>>;
  emails: EmailRow[];
}

const STATUS_TEXT: Record<Status, string> = { PENDING: "Waiting", SENT: "Sent", FAILED: "Failed" };

/** Recent outgoing emails, with failed ones that can be sent again. */
export function EmailLog() {
  const { data: me } = useMe();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<Status | "">("");
  const log = useQuery({
    queryKey: ["email-log", status],
    queryFn: ({ signal }) => api<EmailLogData>(`/email-log${qs({ status })}`, { signal }),
  });
  const retry = useMutation({
    mutationFn: (id: string) => api(`/email-log/${id}/retry`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Will be sent again shortly");
      queryClient.invalidateQueries({ queryKey: ["email-log"] });
    },
    onError: (e) => toast.error(e.message),
  });
  const c = log.data?.counts ?? {};

  return (
    <Card className="max-w-3xl">
      <CardHeader>
        <CardTitle>Email log</CardTitle>
        <CardDescription>
          Emails the system sent or is about to send. Failed sends are retried automatically for about 2½ hours, then marked failed.
          Until an email provider is set up, emails are written to the server log only.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="mb-3 flex flex-wrap gap-1" role="tablist" aria-label="Email status">
          {(["", "PENDING", "SENT", "FAILED"] as const).map((s) => (
            <button
              key={s || "all"}
              type="button"
              role="tab"
              aria-selected={status === s}
              onClick={() => setStatus(s)}
              className={cn("rounded-md border px-2.5 py-1 text-sm", status === s ? "border-primary bg-primary/5 font-medium" : "hover:bg-accent")}
            >
              {s ? `${STATUS_TEXT[s]} (${c[s] ?? 0})` : "All"}
            </button>
          ))}
        </div>
        {log.isPending ? (
          <Skeleton className="h-24 w-full" />
        ) : log.isError ? (
          <FormError messages={[log.error.message]} />
        ) : log.data.emails.length === 0 ? (
          <p className="text-sm text-muted-foreground">No emails.</p>
        ) : (
          <ul className="divide-y rounded-lg border text-sm">
            {log.data.emails.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{e.subject}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {e.to} · {formatDateTime(e.sentAt ?? e.createdAt, me?.school.timezone)}
                    {e.status !== "SENT" && e.attempts ? ` · ${e.attempts} ${e.attempts === 1 ? "try" : "tries"}` : ""}
                    {e.lastError && e.status !== "SENT" ? ` · ${e.lastError}` : ""}
                  </span>
                </span>
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-xs font-medium",
                    e.status === "SENT" && "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
                    e.status === "PENDING" && "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300",
                    e.status === "FAILED" && "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
                  )}
                >
                  {STATUS_TEXT[e.status]}
                </span>
                {e.status === "FAILED" ? (
                  <Button size="sm" variant="outline" disabled={retry.isPending} onClick={() => retry.mutate(e.id)}>
                    Send again
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
