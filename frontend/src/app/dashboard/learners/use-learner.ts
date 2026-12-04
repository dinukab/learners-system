"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { Learner } from "@/lib/learners";

export function useLearner(id: string) {
  return useQuery({
    queryKey: ["learner", id],
    queryFn: ({ signal }) => api<Learner>(`/learners/${id}`, { signal }),
  });
}
