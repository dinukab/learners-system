"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Instructor, Vehicle } from "@/lib/scheduling";

export function useInstructors(enabled = true, all = false) {
  return useQuery({
    queryKey: ["instructors", { all }],
    queryFn: ({ signal }) => api<Instructor[]>(`/instructors${all ? "?all=true" : ""}`, { signal }),
    enabled,
    staleTime: 60_000,
  });
}

export function useVehicles(enabled = true, all = false) {
  return useQuery({
    queryKey: ["vehicles", { all }],
    queryFn: ({ signal }) => api<Vehicle[]>(`/vehicles${all ? "?all=true" : ""}`, { signal }),
    enabled,
    staleTime: 60_000,
  });
}
