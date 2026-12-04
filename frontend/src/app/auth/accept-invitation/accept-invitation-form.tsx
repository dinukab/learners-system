"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { FormError, FormField } from "@/components/form-field";
import { api, ApiError, qs } from "@/lib/api";
import { homeFor, PASSWORD_HINT, setPasswordSchema, type SetPassword } from "@/lib/schemas";
import { ME_KEY } from "@/hooks/use-me";
import type { Me } from "@/lib/types";

interface InvitationInfo {
  email: string;
  firstName: string;
  lastName: string;
  schoolName: string;
  expiresAt: string;
}

export function AcceptInvitationForm() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const token = useSearchParams().get("token") ?? "";
  const [error, setError] = useState<string[] | null>(null);

  const invitation = useQuery({
    queryKey: ["invitation", token],
    queryFn: () => api<InvitationInfo>(`/auth/invitation${qs({ token })}`),
    enabled: token.length > 0,
    retry: false,
  });

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SetPassword>({ resolver: zodResolver(setPasswordSchema) });

  const onSubmit = handleSubmit(async ({ password }) => {
    setError(null);
    try {
      const me = await api<Me>("/auth/accept-invitation", {
        method: "POST",
        body: { token, password },
      });
      queryClient.setQueryData(ME_KEY, me);
      router.replace(homeFor(me.user.permissions, me.user.isSuperAdmin));
    } catch (e) {
      setError(e instanceof ApiError ? e.messages : ["Could not reach the server. Try again."]);
    }
  });

  if (!token || invitation.isError) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Invitation link not valid</CardTitle>
          <CardDescription>
            This link is invalid, has already been used, or has expired. Ask the school to
            send a new invitation.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Link href="/auth/login" className="text-sm underline-offset-4 hover:underline">
            Go to sign in
          </Link>
        </CardContent>
      </Card>
    );
  }

  if (invitation.isPending) {
    return (
      <Card>
        <CardContent className="grid gap-3 py-6">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
        </CardContent>
      </Card>
    );
  }

  const info = invitation.data;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Welcome, {info.firstName}</CardTitle>
        <CardDescription>
          Set a password to finish setting up your {info.schoolName} account.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="grid gap-4" noValidate>
          <FormError messages={error} />
          <FormField label="Email" name="email" value={info.email} readOnly disabled />
          <FormField
            label="Password"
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
            {isSubmitting ? "Setting up…" : "Set password and continue"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
