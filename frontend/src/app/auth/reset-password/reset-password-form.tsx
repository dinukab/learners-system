"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FormError, FormField } from "@/components/form-field";
import { api, ApiError } from "@/lib/api";
import { PASSWORD_HINT, setPasswordSchema, type SetPassword } from "@/lib/schemas";

export function ResetPasswordForm() {
  const router = useRouter();
  const token = useSearchParams().get("token");
  const [error, setError] = useState<string[] | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SetPassword>({ resolver: zodResolver(setPasswordSchema) });

  const onSubmit = handleSubmit(async ({ password }) => {
    setError(null);
    try {
      await api("/auth/reset-password", { method: "POST", body: { token, password } });
      router.replace("/auth/login?reset=1");
    } catch (e) {
      setError(e instanceof ApiError ? e.messages : ["Could not reach the server. Try again."]);
    }
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Choose a new password</CardTitle>
        <CardDescription>You’ll be signed out of every other device.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {!token ? (
          <FormError messages={["This link is incomplete. Open the link from your email again."]} />
        ) : (
          <form onSubmit={onSubmit} className="grid gap-4" noValidate>
            <FormError messages={error} />
            <FormField
              label="New password"
              type="password"
              autoComplete="new-password"
              autoFocus
              hint={PASSWORD_HINT}
              error={errors.password?.message}
              {...register("password")}
            />
            <FormField
              label="Confirm password"
              type="password"
              autoComplete="new-password"
              error={errors.confirm?.message}
              {...register("confirm")}
            />
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Saving…" : "Change password"}
            </Button>
          </form>
        )}
        <Link
          href="/auth/forgot-password"
          className="text-center text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          Request a new link
        </Link>
      </CardContent>
    </Card>
  );
}
