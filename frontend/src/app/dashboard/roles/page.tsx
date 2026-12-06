"use client";

import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Lock, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PageHeader } from "@/components/page-header";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { PermissionGate } from "@/components/permission-gate";
import { FormError, FormField } from "@/components/form-field";
import { useCan } from "@/hooks/use-me";
import { usePermissions, useRoles } from "@/hooks/use-roles";
import { api, ApiError } from "@/lib/api";
import type { Permission, Role } from "@/lib/types";
import { cn } from "@/lib/utils";

export default function RolesPage() {
  return (
    <PermissionGate permission="role.read">
      <RolesEditor />
    </PermissionGate>
  );
}

function RolesEditor() {
  const can = useCan();
  const roles = useRoles();
  const permissions = usePermissions();
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const selected = roles.data?.find((r) => r.key === selectedKey) ?? roles.data?.[0];

  return (
    <>
      <PageHeader
        title="Roles & permissions"
        description="Each role is a set of permissions. A person can hold several roles."
        actions={can("role.manage") ? <CreateRoleDialog onCreated={setSelectedKey} /> : null}
      />
      {roles.isPending || permissions.isPending ? (
        <Skeleton className="h-64 w-full" />
      ) : roles.isError || permissions.isError ? (
        <FormError messages={["Could not load roles."]} />
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[18rem_1fr]">
          <nav aria-label="Roles" className="grid gap-1">
            {roles.data.map((role) => (
              <button
                key={role.key}
                type="button"
                onClick={() => setSelectedKey(role.key)}
                aria-current={selected?.key === role.key ? "true" : undefined}
                className={cn(
                  "flex items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-sm hover:bg-accent",
                  selected?.key === role.key && "bg-accent font-medium",
                )}
              >
                <span className="truncate">{role.name}</span>
                <span className="text-xs text-muted-foreground">
                  {role.userCount} {role.userCount === 1 ? "user" : "users"}
                </span>
              </button>
            ))}
          </nav>
          {selected ? (
            <RolePermissions
              key={`${selected.id}:${selected.permissions.join()}`}
              role={selected}
              catalogue={permissions.data}
              editable={can("role.manage") && selected.key !== "super_admin"}
              onDeleted={() => setSelectedKey(null)}
            />
          ) : null}
        </div>
      )}
    </>
  );
}

function RolePermissions({
  role,
  catalogue,
  editable,
  onDeleted,
}: {
  role: Role;
  catalogue: Permission[];
  editable: boolean;
  onDeleted: () => void;
}) {
  const queryClient = useQueryClient();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const remove = useMutation({
    mutationFn: () => api(`/roles/${role.id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success(`${role.name} deleted`);
      setConfirmDelete(false);
      onDeleted();
      queryClient.invalidateQueries({ queryKey: ["roles"] });
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Something went wrong");
      setConfirmDelete(false);
    },
  });
  const canDelete = editable && !role.isSystem;
  // The parent remounts this (key) when the saved permissions change.
  const [value, setValue] = useState<string[]>(role.permissions);

  const groups = useMemo(() => {
    const map = new Map<string, Permission[]>();
    for (const p of catalogue) map.set(p.group, [...(map.get(p.group) ?? []), p]);
    return [...map.entries()];
  }, [catalogue]);

  const save = useMutation({
    mutationFn: () => api<Role>(`/roles/${role.id}`, { method: "PATCH", body: { permissions: value } }),
    onSuccess: () => {
      toast.success(`${role.name} updated. Changes apply immediately.`);
      queryClient.invalidateQueries({ queryKey: ["roles"] });
      queryClient.invalidateQueries({ queryKey: ["auth", "me"] });
    },
  });

  const dirty = [...value].sort().join() !== [...role.permissions].sort().join();

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          {role.name}
          {role.isSystem ? <Badge variant="outline">System role</Badge> : null}
          {role.key === "super_admin" ? (
            <Badge variant="secondary">
              <Lock className="size-3" aria-hidden /> Always has every permission
            </Badge>
          ) : null}
        </CardTitle>
        {role.description ? <CardDescription>{role.description}</CardDescription> : null}
        {canDelete ? (
          <CardAction>
            <Button
              variant="outline"
              size="sm"
              className="text-destructive hover:text-destructive"
              disabled={role.userCount > 0}
              title={role.userCount > 0 ? "Take this role off everyone who has it first" : undefined}
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 /> Delete role
            </Button>
          </CardAction>
        ) : null}
        {canDelete && role.userCount > 0 ? (
          <p className="text-xs text-muted-foreground">
            {role.userCount} {role.userCount === 1 ? "person has" : "people have"} this role. Take it off them (or
            delete them) before deleting the role.
          </p>
        ) : null}
      </CardHeader>
      <CardContent className="grid gap-6">
        <FormError messages={save.error instanceof ApiError ? save.error.messages : null} />
        {groups.map(([group, perms]) => (
          <fieldset key={group} className="grid gap-2">
            <legend className="mb-1 text-sm font-semibold">{group}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {perms.map((p) => {
                const checked = value.includes(p.key);
                return (
                  <label
                    key={p.key}
                    className={cn(
                      "flex items-start gap-2.5 rounded-md border p-2.5 text-sm",
                      editable ? "cursor-pointer" : "opacity-90",
                    )}
                  >
                    <Checkbox
                      className="mt-0.5"
                      checked={checked}
                      disabled={!editable}
                      onCheckedChange={(next) =>
                        setValue((v) => (next ? [...v, p.key] : v.filter((k) => k !== p.key)))
                      }
                    />
                    <span className="grid gap-0.5">
                      <span>{p.description}</span>
                      <code className="text-xs text-muted-foreground">{p.key}</code>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        ))}
        {editable ? (
          <div className="flex gap-2">
            <Button disabled={!dirty || save.isPending} onClick={() => save.mutate()}>
              {save.isPending ? "Saving…" : "Save permissions"}
            </Button>
            <Button variant="outline" disabled={!dirty} onClick={() => setValue(role.permissions)}>
              Discard changes
            </Button>
          </div>
        ) : null}
      </CardContent>
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete the ${role.name} role?`}
        description="The role and its permission list are removed. This can't be undone."
        confirmLabel="Delete role"
        destructive
        pending={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </Card>
  );
}

function CreateRoleDialog({ onCreated }: { onCreated: (key: string) => void }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const key = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/^(\d)/, "r_$1");

  const create = useMutation({
    mutationFn: () =>
      api<Role>("/roles", {
        method: "POST",
        body: { key, name: name.trim(), description: description.trim() || undefined, permissions: [] },
      }),
    onSuccess: (role) => {
      toast.success(`Role "${role.name}" created. Now choose its permissions.`);
      queryClient.invalidateQueries({ queryKey: ["roles"] });
      onCreated(role.key);
      setOpen(false);
      setName("");
      setDescription("");
    },
  });

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus /> New role
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New role</DialogTitle>
            <DialogDescription>Create it, then tick the permissions it should have.</DialogDescription>
          </DialogHeader>
          <form
            id="role-form"
            className="grid gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              create.mutate();
            }}
          >
            <FormError messages={create.error instanceof ApiError ? create.error.messages : null} />
            <FormField
              label="Name"
              name="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              hint={key ? `Key: ${key}` : "e.g. Branch Manager"}
              required
            />
            <FormField
              label="Description (optional)"
              name="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="role-form" disabled={key.length < 2 || create.isPending}>
              {create.isPending ? "Creating…" : "Create role"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
