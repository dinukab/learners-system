"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { VehicleClass } from "@/lib/learners";

export function useVehicleClasses() {
  return useQuery({
    queryKey: ["vehicle-classes"],
    queryFn: ({ signal }) => api<VehicleClass[]>("/vehicle-classes", { signal }),
    staleTime: 60 * 60_000,
  });
}
