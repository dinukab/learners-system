"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { SchoolLogo } from "@/components/school-logo";
import { Skeleton } from "@/components/ui/skeleton";
import { UserMenu } from "@/components/user-menu";
import { NotificationBell } from "@/components/notification-bell";
import { useMe } from "@/hooks/use-me";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/portal", label: "Home" },
  { href: "/portal/courses", label: "My courses" },
  { href: "/portal/schedule", label: "My schedule" },
  { href: "/portal/payments", label: "Payments" },
  { href: "/portal/exams", label: "Exams" },
  { href: "/portal/account", label: "My account" },
];

/** Layout for the learner portal (My Courses, Schedule, Payments… arrive in later phases). */
export function PortalShell({ children }: { children: ReactNode }) {
  const { data: me, isPending } = useMe();
  const pathname = usePathname();
  const router = useRouter();

  const isStaff = !!me && (me.user.isSuperAdmin || !me.user.permissions.includes("portal.access"));
  useEffect(() => {
    if (isStaff) router.replace("/dashboard");
  }, [isStaff, router]);

  if (isPending || !me || isStaff) {
    return (
      <div className="flex flex-1 items-center justify-center p-8">
        <Skeleton className="h-8 w-48" />
      </div>
    );
  }

  return (
    <div className="flex min-h-svh flex-1 flex-col">
      <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur print:hidden">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-4 px-4">
          <span className="flex items-center gap-2 font-semibold">
            <SchoolLogo size={32} priority />
            <span className="hidden sm:inline">{me.school.name}</span>
          </span>
          <nav aria-label="Portal" className="-mx-1 flex min-w-0 gap-1 overflow-x-auto px-1">
            {LINKS.map((link) => {
              const active = link.href === "/portal" ? pathname === link.href : pathname.startsWith(link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "shrink-0 rounded-md px-2.5 py-1.5 text-sm whitespace-nowrap hover:bg-accent",
                    active && "bg-accent font-medium",
                  )}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto flex items-center gap-1 shrink-0">
            <NotificationBell />
            <UserMenu me={me} accountHref="/portal/account" />
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 p-4 md:p-6">{children}</main>
    </div>
  );
}
