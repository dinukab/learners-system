"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useNow } from "@/hooks/use-now";
import { api } from "@/lib/api";
import { timeAgo, type AppNotification, type NotificationList } from "@/lib/notifications";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";

const KEY = ["notifications"] as const;

/** The bell in the header: unread count, latest notifications, mark as read. */
export function NotificationBell({ className }: { className?: string } = {}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const now = useNow();
  const t = useT();
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const list = useQuery({
    queryKey: KEY,
    queryFn: ({ signal }) => api<NotificationList>("/notifications", { signal }),
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
  const markRead = useMutation({
    mutationFn: (id: string) => api(`/notifications/${id}/read`, { method: "POST" }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
  const markAll = useMutation({
    mutationFn: () => api("/notifications/read-all", { method: "POST" }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });

  // Close on a click outside or Escape.
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!wrapper.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const unread = list.data?.unread ?? 0;
  const items = list.data?.items ?? [];

  const openItem = (n: AppNotification) => {
    if (!n.readAt) markRead.mutate(n.id);
    setOpen(false);
    if (n.link) router.push(n.link);
  };

  return (
    <div ref={wrapper} className="relative">
      <Button
        variant="ghost"
        size="icon"
        aria-label={unread ? t("notif.unread", { n: unread }) : t("notif.title")}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => {
          setOpen((v) => !v);
          if (!open) void list.refetch();
        }}
        className={cn("relative", className)}
      >
        <Bell />
        {unread ? (
          <span className="absolute top-1 right-1 grid min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] leading-4 font-semibold text-white">
            {unread > 99 ? "99+" : unread}
          </span>
        ) : null}
      </Button>
      {open ? (
        <div
          role="dialog"
          aria-label={t("notif.title")}
          className="fixed inset-x-3 top-[calc(3.5rem+env(safe-area-inset-top))] z-50 sm:absolute sm:inset-x-auto sm:top-auto sm:right-0 sm:mt-2 sm:w-96 overflow-hidden rounded-xl border bg-popover text-popover-foreground shadow-lg"
        >
          <div className="flex items-center justify-between border-b px-3 py-2">
            <p className="text-sm font-medium">{t("notif.title")}</p>
            {unread ? (
              <Button size="sm" variant="ghost" disabled={markAll.isPending} onClick={() => markAll.mutate()}>
                {t("notif.markAll")}
              </Button>
            ) : null}
          </div>
          {items.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">
              {list.isPending ? t("notif.loading") : t("notif.empty")}
            </p>
          ) : (
            <ul className="max-h-[70svh] divide-y overflow-y-auto">
              {items.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => openItem(n)}
                    className={cn(
                      "flex w-full gap-2 px-3 py-2.5 text-left text-sm hover:bg-accent focus-visible:bg-accent focus-visible:outline-none",
                      !n.readAt && "bg-primary/5",
                    )}
                  >
                    <span
                      className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-primary")}
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1">
                      <span className={cn("block", !n.readAt && "font-medium")}>
                        {n.title}
                        {!n.readAt ? <span className="sr-only"> (unread)</span> : null}
                      </span>
                      <span className="block text-muted-foreground">{n.body}</span>
                      <span className="block text-xs text-muted-foreground">{timeAgo(n.createdAt, now)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
