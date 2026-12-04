"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Me } from "@/lib/types";

export const ME_KEY = ["auth", "me"] as const;

/** The signed-in user (roles, permissions, school). */
export function useMe() {
  return useQuery({
    queryKey: ME_KEY,
    queryFn: ({ signal }) => api<Me>("/auth/me", { signal }),
    staleTime: 60_000,
    retry: false,
  });
}

/**
 * Whether the signed-in user holds a permission. For showing or hiding UI
 * only: the API checks every request itself.
 */
export function useCan() {
  const { data } = useMe();
  return (permission: string) =>
    !!data && (data.user.isSuperAdmin || data.user.permissions.includes(permission));
}
