"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FormError, FormField } from "@/components/form-field";
import { api, ApiError } from "@/lib/api";
import { homeFor, safeNext } from "@/lib/schemas";
import { ME_KEY } from "@/hooks/use-me";
import type { Me } from "@/lib/types";

const schema = z.object({
  email: z.email("Enter a valid email address"),
  password: z.string().min(1, "Enter your password"),
});
type Values = z.infer<typeof schema>;

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string[] | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema) });

  const onSubmit = handleSubmit(async (values) => {
    setError(null);
    try {
      const me = await api<Me>("/auth/login", { method: "POST", body: values });
      queryClient.setQueryData(ME_KEY, me);
      const home = homeFor(me.user.permissions, me.user.isSuperAdmin);
      router.replace(safeNext(params.get("next"), home));
    } catch (e) {
      if (e instanceof ApiError && e.status === 429) {
        setError(["Too many attempts. Please wait a minute and try again."]);
      } else {
        setError(e instanceof ApiError ? e.messages : ["Could not reach the server. Try again."]);
      }
    }
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Sign in</CardTitle>
        <CardDescription>Use the email address your school registered.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="grid gap-4" noValidate>
          {params.get("expired") && !error ? (
            <FormError messages={["Your session has ended. Please sign in again."]} />
          ) : null}
          {params.get("reset") ? (
            <p role="status" className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
              Password changed. Sign in with your new password.
            </p>
          ) : null}
          <FormError messages={error} />
          <FormField
            label="Email"
            type="email"
            autoComplete="email"
            autoFocus
            error={errors.email?.message}
            {...register("email")}
          />
          <FormField
            label="Password"
            type="password"
            autoComplete="current-password"
            error={errors.password?.message}
            {...register("password")}
          />
          <Button type="submit" disabled={isSubmitting} className="w-full">
            {isSubmitting ? "Signing in…" : "Sign in"}
          </Button>
          <Link
            href="/auth/forgot-password"
            className="text-center text-sm text-muted-foreground underline-offset-4 hover:underline"
          >
            Forgot your password?
          </Link>
        </form>
      </CardContent>
    </Card>
  );
}
