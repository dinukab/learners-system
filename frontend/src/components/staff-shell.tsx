"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { StaffSidebar } from "@/components/staff-sidebar";
import { UserMenu } from "@/components/user-menu";
import { NotificationBell } from "@/components/notification-bell";
import { useCan, useMe } from "@/hooks/use-me";
import { STAFF_NAV } from "@/lib/nav";

/** Layout for every staff page: permission-filtered sidebar + top bar. */
export function StaffShell({ children }: { children: ReactNode }) {
  const { data: me, isPending } = useMe();
  const can = useCan();
  const router = useRouter();

  // Learners have their own portal.
  const isLearnerOnly =
    !!me && !me.user.isSuperAdmin && !me.user.permissions.includes("dashboard.read") &&
    me.user.permissions.includes("portal.access");
  useEffect(() => {
    if (isLearnerOnly) router.replace("/portal");
  }, [isLearnerOnly, router]);

  if (isPending || !me || isLearnerOnly) {
    return (
      <div className="flex flex-1 items-center justify-center p-8">
        <Skeleton className="h-8 w-48" />
      </div>
    );
  }

  const sections = STAFF_NAV.map((section) => ({
    ...section,
    items: section.items.filter(
      (item) => (!item.permission || can(item.permission)) && (!item.instructorOnly || !!me.instructorId),
    ),
  })).filter((section) => section.items.length > 0);

  return (
    <SidebarProvider defaultOpen={!document.cookie.includes("sidebar_state=false")}>
      <div className="contents print:*:hidden">
        <StaffSidebar schoolName={me.school.name} sections={sections} />
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 print:hidden items-center gap-2 border-b bg-background/95 px-4 backdrop-blur">
          <SidebarTrigger />
          <span className="truncate font-semibold md:hidden">{me.school.name}</span>
          <div className="ml-auto flex items-center gap-1">
            <NotificationBell />
            <UserMenu me={me} accountHref="/dashboard/account" />
          </div>
        </header>
        <main className="flex-1 p-4 md:p-6 print:p-0">{children}</main>
      </div>
    </SidebarProvider>
  );
}
