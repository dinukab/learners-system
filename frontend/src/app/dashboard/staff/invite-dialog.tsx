"use client";

import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { toast } from "sonner";
import { CheckCircle2, Copy, KeyRound, Mail, UserPlus } from "lucide-react";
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
import { PasswordField } from "@/components/password-field";
import { RolePicker } from "@/components/role-picker";
import { useRoles } from "@/hooks/use-roles";
import { useMe } from "@/hooks/use-me";
import { api, ApiError } from "@/lib/api";
import { passwordProblem } from "@/lib/password";
import { cn } from "@/lib/utils";
import type { UserSummary } from "@/lib/types";

type Method = "password" | "invite";

const schema = z
  .object({
    firstName: z.string().trim().min(1, "Required").max(80),
    lastName: z.string().trim().min(1, "Required").max(80),
    email: z.email("Enter a valid email address"),
    phone: z
      .string()
      .trim()
      .regex(/^(\+?[0-9 ()-]{7,20})?$/, "Enter a valid phone number")
      .optional(),
    roles: z.array(z.string()).min(1, "Choose at least one role"),
    method: z.enum(["password", "invite"]),
    password: z.string(),
  })
  .superRefine((v, ctx) => {
    const problem = v.method === "password" ? passwordProblem(v.password) : null;
    if (problem) ctx.addIssue({ code: "custom", path: ["password"], message: problem });
  });
type Values = z.infer<typeof schema>;

const METHODS: { value: Method; title: string; hint: string; icon: typeof KeyRound }[] = [
  { value: "password", title: "Set a password now", hint: "Ready to use at once. You give them the email and password.", icon: KeyRound },
  { value: "invite", title: "Email an invitation", hint: "They get a link and choose their own password.", icon: Mail },
];

/** Adds a staff member: either with a password the admin sets, or by email invitation. */
export function InviteDialog() {
  const [open, setOpen] = useState(false);
  const [created, setCreated] = useState<{ email: string; password: string; name: string } | null>(null);
  const { data: me } = useMe();
  const roles = useRoles(open);
  const queryClient = useQueryClient();
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { firstName: "", lastName: "", email: "", phone: "", roles: [], method: "password", password: "" },
  });
  const method = useWatch({ control: form.control, name: "method" });

  const save = useMutation({
    mutationFn: (v: Values) =>
      api<UserSummary>("/users", {
        method: "POST",
        body: {
          firstName: v.firstName,
          lastName: v.lastName,
          email: v.email,
          phone: v.phone || undefined,
          roles: v.roles,
          ...(v.method === "password" ? { password: v.password } : {}),
        },
      }),
    onSuccess: (user, v) => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
      if (v.method === "password") {
        setCreated({ email: user.email, password: v.password, name: `${user.firstName} ${user.lastName}` });
      } else {
        toast.success(`Invitation sent to ${user.email}`);
        close();
      }
    },
  });

  function close() {
    setOpen(false);
    setCreated(null);
    form.reset();
    save.reset();
  }

  async function copyDetails() {
    if (!created) return;
    const text = `${me?.school.name ?? ""}\nSign in: ${window.location.origin}/auth/login\nEmail: ${created.email}\nPassword: ${created.password}`;
    try {
      await navigator.clipboard.writeText(text.trim());
      toast.success("Sign-in details copied");
    } catch {
      toast.error("Could not copy. Select the details and copy them by hand.");
    }
  }

  const errors = form.formState.errors;
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <UserPlus /> Add staff member
      </Button>
      <Dialog open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
        <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-lg">
          {created ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <CheckCircle2 className="size-5 text-emerald-600" aria-hidden /> Account ready
                </DialogTitle>
                <DialogDescription>
                  Give {created.name} these sign-in details. The password isn’t shown again after you close this.
                </DialogDescription>
              </DialogHeader>
              <dl className="grid grid-cols-[6rem_1fr] gap-y-2 rounded-lg border bg-muted/40 p-4 text-sm">
                <dt className="text-muted-foreground">Email</dt>
                <dd className="font-medium break-all">{created.email}</dd>
                <dt className="text-muted-foreground">Password</dt>
                <dd className="font-mono font-medium">{created.password}</dd>
              </dl>
              <DialogFooter>
                <Button variant="outline" onClick={copyDetails}>
                  <Copy /> Copy details
                </Button>
                <Button onClick={close}>Done</Button>
              </DialogFooter>
            </>
          ) : (
            <>
              <DialogHeader>
                <DialogTitle>Add a staff member</DialogTitle>
                <DialogDescription>Choose their role and how they’ll sign in.</DialogDescription>
              </DialogHeader>
              <form
                id="invite-form"
                onSubmit={form.handleSubmit((values) => save.mutate(values))}
                className="grid gap-4"
                noValidate
              >
                <FormError
                  messages={
                    save.error instanceof ApiError
                      ? save.error.messages
                      : save.error
                        ? ["Could not reach the server. Try again."]
                        : null
                  }
                />
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField label="First name" error={errors.firstName?.message} {...form.register("firstName")} />
                  <FormField label="Last name" error={errors.lastName?.message} {...form.register("lastName")} />
                </div>
                <FormField
                  label="Email (used to sign in)"
                  type="email"
                  autoComplete="off"
                  error={errors.email?.message}
                  {...form.register("email")}
                />
                <FormField label="Phone (optional)" type="tel" error={errors.phone?.message} {...form.register("phone")} />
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

                <fieldset className="grid gap-2">
                  <legend className="mb-1.5 text-sm font-medium">How will they sign in?</legend>
                  <div role="radiogroup" className="grid gap-2 sm:grid-cols-2">
                    {METHODS.map((m) => {
                      const selected = method === m.value;
                      return (
                        <button
                          key={m.value}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => form.setValue("method", m.value, { shouldValidate: false })}
                          className={cn(
                            "grid gap-1 rounded-lg border p-3 text-left text-sm transition-colors outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50",
                            selected && "border-primary bg-muted/40 ring-1 ring-primary",
                          )}
                        >
                          <span className="flex items-center gap-2 font-medium">
                            <m.icon className="size-4" aria-hidden /> {m.title}
                          </span>
                          <span className="text-xs text-muted-foreground">{m.hint}</span>
                        </button>
                      );
                    })}
                  </div>
                </fieldset>

                {method === "password" ? (
                  <PasswordField
                    label="Password"
                    error={errors.password?.message}
                    onGenerate={(pw) => form.setValue("password", pw, { shouldValidate: true })}
                    {...form.register("password")}
                  />
                ) : null}
              </form>
              <DialogFooter>
                <Button variant="outline" onClick={close}>
                  Cancel
                </Button>
                <Button type="submit" form="invite-form" disabled={save.isPending}>
                  {save.isPending
                    ? method === "password" ? "Creating…" : "Sending…"
                    : method === "password" ? "Create account" : "Send invitation"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
