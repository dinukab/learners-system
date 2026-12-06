"use client";

import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { LogOut, UserCog } from "lucide-react";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { api } from "@/lib/api";
import { fullName, initials } from "@/lib/format";
import type { Me } from "@/lib/types";
import { useT } from "@/lib/i18n";
import { forgetPortalLink } from "@/lib/pwa";

export function UserMenu({ me, accountHref }: { me: Me; accountHref: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const t = useT();

  async function signOut() {
    try {
      await api("/auth/logout", { method: "POST" });
    } catch {
      // Already signed out: carry on.
    }
    queryClient.clear();
    toast.success(t("menu.signedOut"));
    if (window.location.pathname.startsWith("/portal")) {
      // Signing out of the app on this phone: it must not sign straight back in.
      forgetPortalLink();
      router.replace("/p");
    } else {
      router.replace("/auth/login");
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="flex items-center gap-2 rounded-full p-0.5 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        aria-label={t("menu.account")}
      >
        <Avatar className="size-8">
          <AvatarFallback>{initials(me.user)}</AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            <div className="font-medium text-foreground">{fullName(me.user)}</div>
            <div className="truncate text-xs font-normal text-muted-foreground">{me.user.email}</div>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => router.push(accountHref)}>
          <UserCog /> {t("menu.myAccount")}
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onClick={signOut}>
          <LogOut /> {t("menu.signOut")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
