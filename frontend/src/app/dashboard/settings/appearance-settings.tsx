"use client";

import { useSyncExternalStore } from "react";
import { useTheme } from "next-themes";
import { Check, Monitor, Moon, Sun, type LucideIcon } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type ThemeChoice = "light" | "dark" | "system";

const CHOICES: { value: ThemeChoice; label: string; hint: string; icon: LucideIcon }[] = [
  { value: "light", label: "Light", hint: "Bright background", icon: Sun },
  { value: "dark", label: "Dark", hint: "Easier on the eyes at night", icon: Moon },
  { value: "system", label: "Same as device", hint: "Follows the computer or phone setting", icon: Monitor },
];

/** True after hydration: the saved theme is only known in the browser. */
const useMounted = () =>
  useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

export function AppearanceSettings() {
  const { theme, setTheme } = useTheme();
  const mounted = useMounted();
  const current = mounted ? ((theme as ThemeChoice | undefined) ?? "light") : null;

  return (
    <Card className="max-w-3xl">
      <CardHeader>
        <CardTitle>Appearance</CardTitle>
        <CardDescription>
          Choose light or dark mode. This is saved on this browser only, so each person and device can pick their own.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div role="radiogroup" aria-label="Colour mode" className="grid gap-3 sm:grid-cols-3">
          {CHOICES.map((choice) => {
            const selected = current === choice.value;
            return (
              <button
                key={choice.value}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setTheme(choice.value)}
                className={cn(
                  "group grid gap-3 rounded-xl border p-3 text-left transition-colors outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50",
                  selected && "border-[#0356c5] ring-1 ring-[#0356c5] dark:border-[#5c9bff] dark:ring-[#5c9bff]",
                )}
              >
                <ThemePreview mode={choice.value} />
                <span className="flex items-start gap-2">
                  <choice.icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="grid flex-1 gap-0.5">
                    <span className="text-sm font-medium">{choice.label}</span>
                    <span className="text-xs text-muted-foreground">{choice.hint}</span>
                  </span>
                  <Check
                    className={cn("size-4 shrink-0 text-[#0356c5] dark:text-[#5c9bff]", !selected && "invisible")}
                    aria-hidden
                  />
                </span>
              </button>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

/** A tiny picture of the app: top bar, left bar and a page with two cards. */
function ThemePreview({ mode }: { mode: ThemeChoice }) {
  if (mode === "system") {
    return (
      <div className="relative h-20 overflow-hidden rounded-lg ring-1 ring-border" aria-hidden>
        <div className="absolute inset-0 [clip-path:polygon(0_0,100%_0,0_100%)]">
          <Mini dark={false} />
        </div>
        <div className="absolute inset-0 [clip-path:polygon(100%_0,100%_100%,0_100%)]">
          <Mini dark />
        </div>
      </div>
    );
  }
  return (
    <div className="h-20 overflow-hidden rounded-lg ring-1 ring-border" aria-hidden>
      <Mini dark={mode === "dark"} />
    </div>
  );
}

function Mini({ dark }: { dark: boolean }) {
  return (
    <div className={cn("flex size-full", dark ? "bg-[#1c1c1c]" : "bg-[#f5f5f5]")}>
      <div className={cn("w-1/4 border-r p-1.5", dark ? "border-white/10 bg-[#262626]" : "border-black/5 bg-white")}>
        <div className="mb-1.5 size-3 rounded-full bg-[#0356c5]" />
        <div className={cn("mb-1 h-1 rounded", dark ? "bg-[#5c9bff]/60" : "bg-[#0356c5]/40")} />
        <div className={cn("mb-1 h-1 rounded", dark ? "bg-white/20" : "bg-black/10")} />
        <div className={cn("h-1 rounded", dark ? "bg-white/20" : "bg-black/10")} />
      </div>
      <div className="flex flex-1 flex-col">
        <div className="h-3 bg-[linear-gradient(90deg,#02060e,#0356c5)]" />
        <div className="grid flex-1 grid-cols-2 gap-1.5 p-1.5">
          <div className={cn("rounded", dark ? "bg-[#262626]" : "bg-white")} />
          <div className={cn("rounded", dark ? "bg-[#262626]" : "bg-white")} />
        </div>
      </div>
    </div>
  );
}
