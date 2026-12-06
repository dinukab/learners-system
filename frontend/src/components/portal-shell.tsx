"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { CalendarDays, CreditCard, GraduationCap, House, MonitorPlay, type LucideIcon } from "lucide-react";
import { SchoolLogo } from "@/components/school-logo";
import { Skeleton } from "@/components/ui/skeleton";
import { UserMenu } from "@/components/user-menu";
import { NotificationBell } from "@/components/notification-bell";
import { LanguageMenu, ThemeToggle } from "@/components/portal-controls";
import { PwaSetup } from "@/components/install-app";
import { useMe } from "@/hooks/use-me";
import { I18nProvider, useT, type MessageKey } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const LINKS: { href: string; label: MessageKey; short: MessageKey; icon: LucideIcon }[] = [
  { href: "/portal", label: "nav.home", short: "nav.short.home", icon: House },
  { href: "/portal/courses", label: "nav.courses", short: "nav.short.courses", icon: MonitorPlay },
  { href: "/portal/schedule", label: "nav.schedule", short: "nav.short.schedule", icon: CalendarDays },
  { href: "/portal/payments", label: "nav.payments", short: "nav.short.payments", icon: CreditCard },
  { href: "/portal/exams", label: "nav.exams", short: "nav.short.exams", icon: GraduationCap },
];

const isActive = (href: string, pathname: string) =>
  href === "/portal" ? pathname === href : pathname.startsWith(href);

/** Layout for the learner portal. Phones get a bottom tab bar; wider screens a top bar. */
export function PortalShell({ children }: { children: ReactNode }) {
  return (
    <I18nProvider>
      <PwaSetup />
      <PortalFrame>{children}</PortalFrame>
    </I18nProvider>
  );
}

function PortalFrame({ children }: { children: ReactNode }) {
  const { data: me, isPending } = useMe();
  const pathname = usePathname();
  const router = useRouter();
  const t = useT();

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
      <header className="sticky top-0 z-30 border-b bg-background/95 pt-[env(safe-area-inset-top)] backdrop-blur print:hidden">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-2 px-3 sm:gap-4 sm:px-4">
          <Link href="/portal" className="flex min-w-0 items-center gap-2 font-semibold">
            <SchoolLogo size={32} priority />
            <span className="hidden truncate sm:inline">{me.school.name}</span>
          </Link>
          <nav aria-label={t("nav.label")} className="hidden min-w-0 gap-1 md:flex">
            {LINKS.map((link) => {
              const active = isActive(link.href, pathname);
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
                  {t(link.label)}
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto flex shrink-0 items-center gap-0.5">
            <LanguageMenu />
            <ThemeToggle />
            <NotificationBell />
            <UserMenu me={me} accountHref="/portal/account" />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-3 pt-4 pb-[calc(5rem+env(safe-area-inset-bottom))] sm:px-4 md:p-6">
        {children}
      </main>

      {/* Phones: thumb-reach tab bar. */}
      <nav
        aria-label={t("nav.label")}
        className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden print:hidden"
      >
        <ul className="mx-auto grid max-w-md grid-cols-5">
          {LINKS.map((link) => {
            const active = isActive(link.href, pathname);
            return (
              <li key={link.href}>
                <Link
                  href={link.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-16 flex-col items-center justify-center gap-1 px-0.5 text-[11px] leading-tight text-muted-foreground transition-colors focus-visible:bg-accent focus-visible:outline-none",
                    active && "font-semibold text-primary",
                  )}
                >
                  <span
                    className={cn(
                      "grid h-7 w-12 place-items-center rounded-full transition-colors",
                      active && "bg-primary/10",
                    )}
                  >
                    <link.icon className="size-5" aria-hidden />
                  </span>
                  <span className="w-full truncate text-center">{t(link.short)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
