"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { api, ApiError } from "@/lib/api";

/**
 * A red "Delete" button with a confirmation step. Sends DELETE to `path`, refreshes the
 * given queries and goes back to `backTo`. The server's reason is shown if it refuses
 * (for example, upcoming lessons still use the record).
 */
export function DeleteRecordButton({
  path,
  title,
  description,
  successMessage,
  backTo,
  invalidate,
  size = "sm",
}: {
  path: string;
  title: string;
  description: ReactNode;
  successMessage: string;
  backTo: string;
  invalidate: string[][];
  size?: "sm" | "default";
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const remove = useMutation({
    mutationFn: () => api(path, { method: "DELETE" }),
    onSuccess: () => {
      toast.success(successMessage);
      for (const queryKey of invalidate) queryClient.invalidateQueries({ queryKey });
      router.replace(backTo);
    },
    onError: (error) => {
      toast.error(error instanceof ApiError ? error.message : "Something went wrong");
      setOpen(false);
    },
  });
  return (
    <>
      <Button variant="destructive" size={size} onClick={() => setOpen(true)}>
        <Trash2 /> Delete
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={title}
        description={description}
        confirmLabel="Delete"
        destructive
        pending={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </>
  );
}
