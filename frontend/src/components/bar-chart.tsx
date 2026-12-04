"use client";

import { cn } from "@/lib/utils";

export interface Bar {
  key: string;
  /** Short axis label, e.g. "5 Jan". */
  label: string;
  value: number;
  /** Shown in the tooltip, e.g. "Rs 45,000.00" or "3 lessons". */
  display: string;
}

/**
 * One-series column chart: thin bars from a shared baseline, a tooltip on
 * hover, and a recessive axis. The page shows the same numbers in a table.
 */
export function BarChart({
  bars,
  title,
  height = 160,
  className,
}: {
  bars: Bar[];
  /** Names the series (no legend for one series). */
  title: string;
  height?: number;
  className?: string;
}) {
  const max = Math.max(0, ...bars.map((b) => b.value));
  const total = bars.reduce((s, b) => s + b.value, 0);
  // Label at most ~8 ticks so they never collide.
  const every = Math.max(1, Math.ceil(bars.length / 8));
  const peak = bars.reduce<Bar | null>((best, b) => (!best || b.value > best.value ? b : best), null);

  return (
    <figure className={cn("grid gap-2", className)}>
      <figcaption className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <span className="font-medium">{title}</span>
        {max > 0 && peak ? <span className="text-xs text-muted-foreground">Highest: {peak.label}, {peak.display}</span> : null}
      </figcaption>
      {total === 0 ? (
        <p className="grid place-items-center rounded-lg border border-dashed text-sm text-muted-foreground" style={{ height }}>
          Nothing in these dates
        </p>
      ) : (
        <div aria-hidden>
          <div className="flex items-end gap-[2px] border-b border-border" style={{ height }}>
            {bars.map((b) => (
              <div key={b.key} className="group relative flex h-full min-w-0 flex-1 items-end justify-center">
                {/* Hit area is the whole column, taller than the bar. */}
                <div
                  className="w-full max-w-10 rounded-t-[4px] bg-primary transition-opacity group-hover:opacity-80"
                  style={{ height: b.value > 0 ? `max(2px, ${(b.value / max) * 100}%)` : 0 }}
                />
                <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 rounded-md border bg-popover px-2 py-1 text-xs whitespace-nowrap text-popover-foreground shadow-md group-hover:block">
                  <span className="font-medium">{b.label}</span>: {b.display}
                </div>
              </div>
            ))}
          </div>
          <div className="mt-1 flex gap-[2px] text-[10px] text-muted-foreground">
            {bars.map((b, i) => (
              <span key={b.key} className="min-w-0 flex-1 truncate text-center">
                {i % every === 0 ? b.label : ""}
              </span>
            ))}
          </div>
        </div>
      )}
    </figure>
  );
}
