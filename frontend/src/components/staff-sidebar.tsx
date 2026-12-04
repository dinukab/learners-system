"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SchoolLogo } from "@/components/school-logo";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import type { NavSection } from "@/lib/nav";

/**
 * Menu item on the white bar. Hover is a light grey wash; the current page
 * gets a pale-blue fill, brand-blue text and a brand-blue edge so it reads at a glance.
 */
const NAV_ITEM =
  "h-9 text-sidebar-foreground transition-colors hover:bg-slate-100 hover:text-sidebar-accent-foreground dark:hover:bg-white/5 [&_svg]:text-slate-500 dark:[&_svg]:text-slate-400 hover:[&_svg]:text-sidebar-accent-foreground data-active:bg-sidebar-accent data-active:font-medium data-active:text-sidebar-primary data-active:shadow-[inset_3px_0_0_0_var(--sidebar-primary)] data-active:[&_svg]:text-sidebar-primary";

/**
 * Staff left bar. On desktop it collapses to icons (button, edge rail or
 * Ctrl+B); on phones it slides in over the page.
 */
export function StaffSidebar({ schoolName, sections }: { schoolName: string; sections: NavSection[] }) {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="h-14 shrink-0 justify-center border-b border-sidebar-border">
        <div className="flex items-center gap-2.5 px-1 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
          <SchoolLogo size={36} priority className="ring-1 ring-sidebar-border group-data-[collapsible=icon]:size-8" />
          <span className="truncate font-semibold tracking-tight text-slate-900 dark:text-white group-data-[collapsible=icon]:hidden">
            {schoolName}
          </span>
        </div>
      </SidebarHeader>
      <SidebarContent className="overflow-hidden">
        <ScrollArea className="min-h-0 flex-1 [&_[data-slot=scroll-area-thumb]]:bg-slate-300 dark:[&_[data-slot=scroll-area-thumb]]:bg-white/20">
          <nav aria-label="Main">
            {sections.map((section, i) => (
              <SidebarGroup key={section.title ?? i}>
                {section.title ? (
                  <SidebarGroupLabel className="text-[11px] font-semibold tracking-[0.08em] text-slate-500 uppercase dark:text-slate-400">{section.title}</SidebarGroupLabel>
                ) : null}
                <SidebarGroupContent>
                  <SidebarMenu className="gap-1">
                    {section.items.map((item) => {
                      const active =
                        item.href === "/dashboard" ? pathname === item.href : pathname.startsWith(item.href);
                      return (
                        <SidebarMenuItem key={item.href}>
                          <SidebarMenuButton
                            isActive={active}
                            tooltip={item.label}
                            className={NAV_ITEM}
                            render={
                              <Link
                                href={item.href}
                                aria-current={active ? "page" : undefined}
                                onClick={() => setOpenMobile(false)}
                              />
                            }
                          >
                            <item.icon aria-hidden />
                            <span>{item.label}</span>
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      );
                    })}
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            ))}
          </nav>
        </ScrollArea>
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  );
}
