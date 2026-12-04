"use client";

import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { toast } from "sonner";
import { UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FormError, FormField } from "@/components/form-field";
import { RolePicker } from "@/components/role-picker";
import { useRoles } from "@/hooks/use-roles";
import { useMe } from "@/hooks/use-me";
import { api, ApiError } from "@/lib/api";
import type { UserSummary } from "@/lib/types";

const schema = z.object({
  firstName: z.string().trim().min(1, "Required").max(80),
  lastName: z.string().trim().min(1, "Required").max(80),
  email: z.email("Enter a valid email address"),
  phone: z
    .string()
    .trim()
    .regex(/^(\+?[0-9 ()-]{7,20})?$/, "Enter a valid phone number")
    .optional(),
  roles: z.array(z.string()).min(1, "Choose at least one role"),
});
type Values = z.infer<typeof schema>;

export function InviteDialog() {
  const [open, setOpen] = useState(false);
  const { data: me } = useMe();
  const roles = useRoles(open);
  const queryClient = useQueryClient();
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { firstName: "", lastName: "", email: "", phone: "", roles: [] },
  });

  const invite = useMutation({
    mutationFn: (values: Values) =>
      api<UserSummary>("/users", {
        method: "POST",
        body: { ...values, phone: values.phone || undefined },
      }),
    onSuccess: (user) => {
      toast.success(`Invitation sent to ${user.email}`);
      queryClient.invalidateQueries({ queryKey: ["users"] });
      form.reset();
      setOpen(false);
    },
  });

  const errors = form.formState.errors;
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <UserPlus /> Invite staff
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) invite.reset();
        }}
      >
        <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Invite a staff member</DialogTitle>
            <DialogDescription>
              They’ll get an email with a link to set their own password.
            </DialogDescription>
          </DialogHeader>
          <form
            id="invite-form"
            onSubmit={form.handleSubmit((values) => invite.mutate(values))}
            className="grid gap-4"
            noValidate
          >
            <FormError
              messages={
                invite.error instanceof ApiError
                  ? invite.error.messages
                  : invite.error
                    ? ["Could not reach the server. Try again."]
                    : null
              }
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="First name" error={errors.firstName?.message} {...form.register("firstName")} />
              <FormField label="Last name" error={errors.lastName?.message} {...form.register("lastName")} />
            </div>
            <FormField label="Email" type="email" error={errors.email?.message} {...form.register("email")} />
            <FormField
              label="Phone (optional)"
              type="tel"
              error={errors.phone?.message}
              {...form.register("phone")}
            />
            <Controller
              control={form.control}
              name="roles"
              render={({ field }) => (
                <RolePicker
                  roles={roles.data ?? []}
                  value={field.value}
                  onChange={field.onChange}
                  allowSuperAdmin={me?.user.isSuperAdmin}
                  error={errors.roles?.message}
                />
              )}
            />
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="invite-form" disabled={invite.isPending}>
              {invite.isPending ? "Sending…" : "Send invitation"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
