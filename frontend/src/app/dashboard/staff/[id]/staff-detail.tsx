"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { ArrowLeft, Ban, KeyRound, LogOut, Mail, RotateCcw, Trash2, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FormError, FormField } from "@/components/form-field";
import { RolePicker } from "@/components/role-picker";
import { PasswordField } from "@/components/password-field";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { passwordProblem } from "@/lib/password";
import { useCan, useMe } from "@/hooks/use-me";
import { useRoles } from "@/hooks/use-roles";
import { api, ApiError, qs } from "@/lib/api";
import { formatDateTime, fullName, humanize } from "@/lib/format";
import type { AuditLogEntry, Paginated, SessionInfo, UserSummary } from "@/lib/types";

type StatusAction = "activate" | "suspend" | "deactivate" | "revoke-sessions" | "resend-invitation";

const ACTIONS: Record<
  StatusAction,
  { title: string; description: string; confirm: string; destructive?: boolean; done: string }
> = {
  suspend: {
    title: "Suspend this account?",
    description: "They are signed out everywhere at once and can't sign in until reactivated.",
    confirm: "Suspend",
    destructive: true,
    done: "Account suspended",
  },
  deactivate: {
    title: "Deactivate this account?",
    description:
      "Use this when someone leaves the school. They are signed out and any pending invitation is cancelled. Their history is kept.",
    confirm: "Deactivate",
    destructive: true,
    done: "Account deactivated",
  },
  activate: {
    title: "Reactivate this account?",
    description: "They will be able to sign in again with their existing password.",
    confirm: "Reactivate",
    done: "Account reactivated",
  },
  "revoke-sessions": {
    title: "Sign out of all devices?",
    description: "Every open session for this person ends now. Use this if a device is lost or an account may be compromised.",
    confirm: "Sign out everywhere",
    destructive: true,
    done: "Signed out of all devices",
  },
  "resend-invitation": {
    title: "Resend the invitation?",
    description: "A new link is emailed and the previous one stops working.",
    confirm: "Resend",
    done: "Invitation sent",
  },
};

export function StaffDetail() {
  const { id } = useParams<{ id: string }>();
  const can = useCan();
  const { data: me } = useMe();
  const queryClient = useQueryClient();
  const [pendingAction, setPendingAction] = useState<StatusAction | null>(null);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const router = useRouter();

  const user = useQuery({
    queryKey: ["users", id],
    queryFn: ({ signal }) => api<UserSummary>(`/users/${id}`, { signal }),
  });
  const sessions = useQuery({
    queryKey: ["users", id, "sessions"],
    queryFn: ({ signal }) => api<SessionInfo[]>(`/users/${id}/sessions`, { signal }),
    enabled: can("user.manage"),
  });
  const activity = useQuery({
    queryKey: ["audit", { entityId: id }],
    queryFn: ({ signal }) =>
      api<Paginated<AuditLogEntry>>(
        `/audit-logs${qs({ entityType: "user", entityId: id, pageSize: 10 })}`,
        { signal },
      ),
    enabled: can("audit.read"),
  });

  const action = useMutation({
    mutationFn: (kind: StatusAction) => api(`/users/${id}/${kind}`, { method: "POST" }),
    onSuccess: (_data, kind) => {
      toast.success(ACTIONS[kind].done);
      setPendingAction(null);
      queryClient.invalidateQueries({ queryKey: ["users"] });
      queryClient.invalidateQueries({ queryKey: ["audit"] });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Something went wrong");
      setPendingAction(null);
    },
  });

  const remove = useMutation({
    mutationFn: () => api(`/users/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success("Staff member deleted");
      queryClient.invalidateQueries({ queryKey: ["users"] });
      queryClient.invalidateQueries({ queryKey: ["roles"] });
      router.replace("/dashboard/staff");
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Something went wrong");
      setConfirmDelete(false);
    },
  });

  if (user.isError) {
    return (
      <FormError
        messages={user.error instanceof ApiError ? user.error.messages : ["Could not load this user."]}
      />
    );
  }
  if (user.isPending) return <Skeleton className="h-40 w-full max-w-2xl" />;

  const u = user.data;
  const isSelf = me?.user.id === u.id;
  const canManage = can("user.manage") && !isSelf;
  const tz = me?.school.timezone;

  return (
    <>
      <Link
        href="/dashboard/staff"
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> Staff & users
      </Link>
      <PageHeader
        title={fullName(u)}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            {u.email} <StatusBadge status={u.status} />
          </span>
        }
        actions={
          canManage ? (
            <>
              {u.status === "INVITED" ? (
                <Button variant="outline" onClick={() => setPendingAction("resend-invitation")}>
                  <Mail /> Resend invitation
                </Button>
              ) : null}
              {u.status === "ACTIVE" ? (
                <Button variant="outline" onClick={() => setPendingAction("suspend")}>
                  <Ban /> Suspend
                </Button>
              ) : null}
              {(u.status === "SUSPENDED" || u.status === "DEACTIVATED") ? (
                <Button variant="outline" onClick={() => setPendingAction("activate")}>
                  <RotateCcw /> Reactivate
                </Button>
              ) : null}
              {u.status === "ACTIVE" || u.status === "INVITED" ? (
                <Button variant="outline" onClick={() => setPasswordOpen(true)}>
                  <KeyRound /> Set password
                </Button>
              ) : null}
              {u.status !== "DEACTIVATED" ? (
                <Button variant="outline" onClick={() => setPendingAction("deactivate")}>
                  <UserX /> Deactivate
                </Button>
              ) : null}
              <Button variant="destructive" onClick={() => setConfirmDelete(true)}>
                <Trash2 /> Delete
              </Button>
            </>
          ) : null
        }
      />

      {isSelf ? (
        <p className="mb-4 text-sm text-muted-foreground">
          This is your own account. Change your details from{" "}
          <Link href="/dashboard/account" className="underline underline-offset-4">
            My account
          </Link>
          ; another admin must change your roles or status.
        </p>
      ) : null}

      {u.invitation ? (
        <p className="mb-4 rounded-md bg-sky-50 px-3 py-2 text-sm text-sky-900 dark:bg-sky-950 dark:text-sky-100">
          Invitation sent {formatDateTime(u.invitation.sentAt, tz)}
          {u.invitation.expired
            ? ". It has expired; resend it so they can set a password."
            : ` · expires ${formatDateTime(u.invitation.expiresAt, tz)}`}
        </p>
      ) : null}

      <div className="grid items-start gap-6 xl:grid-cols-2">
        <DetailsCard user={u} editable={canManage} />
        <RolesCard
          key={u.roles.map((r) => r.key).join()}
          user={u}
          editable={can("role.manage") && !isSelf}
        />

        {sessions.data ? (
          <Card>
            <CardHeader>
              <CardTitle>Signed-in devices</CardTitle>
              <CardDescription>
                {sessions.data.length === 0
                  ? "Not signed in anywhere."
                  : `${sessions.data.length} active ${sessions.data.length === 1 ? "session" : "sessions"}.`}
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3">
              {sessions.data.map((s, i) => (
                <div key={i} className="rounded-md border p-2.5 text-sm">
                  <div className="truncate">{s.metadata?.userAgent || "Unknown device"}</div>
                  <div className="text-xs text-muted-foreground">
                    {s.metadata?.ip ? `${s.metadata.ip} · ` : ""}last active {formatDateTime(s.lastActiveAt, tz)}
                  </div>
                </div>
              ))}
              {canManage && sessions.data.length > 0 ? (
                <Button
                  variant="outline"
                  className="justify-self-start"
                  onClick={() => setPendingAction("revoke-sessions")}
                >
                  <LogOut /> Sign out everywhere
                </Button>
              ) : null}
            </CardContent>
          </Card>
        ) : null}

        {activity.data ? (
          <Card>
            <CardHeader>
              <CardTitle>Recent activity</CardTitle>
              <CardDescription>Changes made to this account.</CardDescription>
            </CardHeader>
            <CardContent>
              {activity.data.items.length === 0 ? (
                <p className="text-sm text-muted-foreground">No activity yet.</p>
              ) : (
                <ol className="grid gap-2 text-sm">
                  {activity.data.items.map((entry) => (
                    <li key={entry.id} className="flex flex-wrap justify-between gap-x-3">
                      <span>
                        {humanize(entry.action)}
                        {entry.actor ? (
                          <span className="text-muted-foreground"> by {fullName(entry.actor)}</span>
                        ) : null}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {formatDateTime(entry.createdAt, tz)}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>
        ) : null}
      </div>

      {pendingAction ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setPendingAction(null)}
          title={ACTIONS[pendingAction].title}
          description={ACTIONS[pendingAction].description}
          confirmLabel={ACTIONS[pendingAction].confirm}
          destructive={ACTIONS[pendingAction].destructive}
          pending={action.isPending}
          onConfirm={() => action.mutate(pendingAction)}
        />
      ) : null}

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete ${fullName(u)}?`}
        description="They are removed from the staff list, signed out everywhere, and can no longer sign in. Their email can be used for a new account. Past records (receipts, lessons, history) keep their name. This can't be undone."
        confirmLabel="Delete"
        destructive
        pending={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
      {passwordOpen ? <SetPasswordDialog user={u} onClose={() => setPasswordOpen(false)} /> : null}
    </>
  );
}

/** Admin sets a new password for someone (no email needed); they are signed out everywhere. */
function SetPasswordDialog({ user, onClose }: { user: UserSummary; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [password, setPassword] = useState("");
  const [touched, setTouched] = useState(false);
  const [done, setDone] = useState(false);
  const problem = passwordProblem(password);

  const save = useMutation({
    mutationFn: () => api<UserSummary>(`/users/${user.id}/password`, { method: "POST", body: { password } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
      queryClient.invalidateQueries({ queryKey: ["audit"] });
      setDone(true);
    },
  });

  async function copy() {
    try {
      await navigator.clipboard.writeText(`Email: ${user.email}
Password: ${password}`);
      toast.success("Sign-in details copied");
    } catch {
      toast.error("Could not copy. Select the details and copy them by hand.");
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{done ? "Password changed" : `Set a new password for ${user.firstName}`}</DialogTitle>
          <DialogDescription>
            {done
              ? "Give them the new password. They were signed out everywhere and must sign in again."
              : "Use this when they forgot their password. They’ll be signed out on every device."}
          </DialogDescription>
        </DialogHeader>
        {done ? (
          <dl className="grid grid-cols-[6rem_1fr] gap-y-2 rounded-lg border bg-muted/40 p-4 text-sm">
            <dt className="text-muted-foreground">Email</dt>
            <dd className="font-medium break-all">{user.email}</dd>
            <dt className="text-muted-foreground">Password</dt>
            <dd className="font-mono font-medium">{password}</dd>
          </dl>
        ) : (
          <form
            id="set-password-form"
            className="grid gap-4"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              setTouched(true);
              if (!problem) save.mutate();
            }}
          >
            <FormError messages={save.error instanceof ApiError ? save.error.messages : null} />
            <PasswordField
              label="New password"
              name="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onGenerate={setPassword}
              error={touched && problem ? problem : undefined}
            />
          </form>
        )}
        <DialogFooter>
          {done ? (
            <>
              <Button variant="outline" onClick={copy}>
                Copy details
              </Button>
              <Button onClick={onClose}>Done</Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" form="set-password-form" disabled={save.isPending}>
                {save.isPending ? "Saving…" : "Set password"}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const detailsSchema = z.object({
  firstName: z.string().trim().min(1, "Required").max(80),
  lastName: z.string().trim().min(1, "Required").max(80),
  phone: z.string().trim().regex(/^(\+?[0-9 ()-]{7,20})?$/, "Enter a valid phone number"),
});
type Details = z.infer<typeof detailsSchema>;

function DetailsCard({ user, editable }: { user: UserSummary; editable: boolean }) {
  const queryClient = useQueryClient();
  const form = useForm<Details>({
    resolver: zodResolver(detailsSchema),
    values: { firstName: user.firstName, lastName: user.lastName, phone: user.phone ?? "" },
  });
  const save = useMutation({
    mutationFn: (values: Details) =>
      api<UserSummary>(`/users/${user.id}`, {
        method: "PATCH",
        body: { ...values, phone: values.phone || null },
      }),
    onSuccess: () => {
      toast.success("Details saved");
      queryClient.invalidateQueries({ queryKey: ["users"] });
    },
  });
  const errors = form.formState.errors;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Details</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={form.handleSubmit((v) => save.mutate(v))} className="grid gap-4" noValidate>
          <FormError messages={save.error instanceof ApiError ? save.error.messages : null} />
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="First name" disabled={!editable} error={errors.firstName?.message} {...form.register("firstName")} />
            <FormField label="Last name" disabled={!editable} error={errors.lastName?.message} {...form.register("lastName")} />
          </div>
          <FormField label="Phone" type="tel" disabled={!editable} error={errors.phone?.message} {...form.register("phone")} />
          {editable ? (
            <Button
              type="submit"
              className="justify-self-start"
              disabled={save.isPending || !form.formState.isDirty}
            >
              {save.isPending ? "Saving…" : "Save details"}
            </Button>
          ) : null}
        </form>
      </CardContent>
    </Card>
  );
}

function RolesCard({ user, editable }: { user: UserSummary; editable: boolean }) {
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const roles = useRoles(editable);
  const current = user.roles.map((r) => r.key);
  // The parent remounts this (key) when the saved roles change.
  const [value, setValue] = useState<string[]>(current);

  const save = useMutation({
    mutationFn: (next: string[]) =>
      api<UserSummary>(`/users/${user.id}/roles`, { method: "PUT", body: { roles: next } }),
    onSuccess: () => {
      toast.success("Roles updated. The change applies immediately.");
      queryClient.invalidateQueries({ queryKey: ["users"] });
      queryClient.invalidateQueries({ queryKey: ["roles"] });
    },
  });

  const dirty = [...value].sort().join() !== [...current].sort().join();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Roles</CardTitle>
        <CardDescription>What this person can see and do.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {!editable || !roles.data ? (
          <ul className="grid gap-1 text-sm">
            {user.roles.map((r) => (
              <li key={r.key}>{r.name}</li>
            ))}
          </ul>
        ) : (
          <>
            <FormError messages={save.error instanceof ApiError ? save.error.messages : null} />
            <RolePicker
              roles={roles.data}
              value={value}
              onChange={setValue}
              allowSuperAdmin={me?.user.isSuperAdmin}
              allowLearner={current.includes("learner")}
              error={value.length === 0 ? "Choose at least one role" : undefined}
            />
            <Button
              className="justify-self-start"
              disabled={!dirty || value.length === 0 || save.isPending}
              onClick={() => save.mutate(value)}
            >
              {save.isPending ? "Saving…" : "Save roles"}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
