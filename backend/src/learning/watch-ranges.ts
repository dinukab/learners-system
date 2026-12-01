/** A played stretch of video in whole seconds: [start, end). */
export type Range = [number, number];

/** Clamps to [0, duration], rounds outwards to whole seconds and drops empty ranges. */
export function cleanRanges(ranges: readonly (readonly [number, number])[], duration: number): Range[] {
  const out: Range[] = [];
  for (const [a, b] of ranges) {
    const start = Math.max(0, Math.floor(Math.min(a, b)));
    const end = Math.min(duration, Math.ceil(Math.max(a, b)));
    if (end > start) out.push([start, end]);
  }
  return out;
}

/** Sorts and merges overlapping or touching ranges. */
export function mergeRanges(ranges: readonly Range[]): Range[] {
  const sorted = [...ranges].sort((x, y) => x[0] - y[0]);
  const out: Range[] = [];
  for (const [start, end] of sorted) {
    const last = out.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else out.push([start, end]);
  }
  return out;
}

export function totalSeconds(ranges: readonly Range[]): number {
  return ranges.reduce((sum, [start, end]) => sum + (end - start), 0);
}

/** Reads ranges saved as JSON, ignoring anything malformed. */
export function readRanges(value: unknown): Range[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (r): r is Range => Array.isArray(r) && r.length === 2 && Number.isInteger(r[0]) && Number.isInteger(r[1]) && r[1] > r[0],
  );
}
