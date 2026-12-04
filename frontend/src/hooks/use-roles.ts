"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Permission, Role } from "@/lib/types";

export function useRoles(enabled = true) {
  return useQuery({
    queryKey: ["roles"],
    queryFn: ({ signal }) => api<Role[]>("/roles", { signal }),
    enabled,
  });
}

export function usePermissions(enabled = true) {
  return useQuery({
    queryKey: ["permissions"],
    queryFn: ({ signal }) => api<Permission[]>("/permissions", { signal }),
    enabled,
    staleTime: Infinity,
  });
}
