export interface TimeWindow { start: Date; end: Date }
export const MAX_WINDOWS = 100;

export class WindowError extends Error {}

/** Validate, sort and merge overlapping/adjacent half-open [start,end) windows. */
export function normalizeWindows(input: TimeWindow[]): TimeWindow[] {
  if (input.length > MAX_WINDOWS) throw new WindowError(`Too many windows (max ${MAX_WINDOWS})`);
  for (const w of input) {
    if (Number.isNaN(w.start.getTime()) || Number.isNaN(w.end.getTime())) throw new WindowError("Invalid date");
    if (w.start.getTime() >= w.end.getTime()) throw new WindowError("Window start must be before end");
  }
  const sorted = [...input].sort((a, b) => a.start.getTime() - b.start.getTime());
  const out: TimeWindow[] = [];
  for (const w of sorted) {
    const last = out[out.length - 1];
    if (last && w.start.getTime() <= last.end.getTime()) {
      if (w.end.getTime() > last.end.getTime()) last.end = w.end;
    } else out.push({ start: w.start, end: w.end });
  }
  return out;
}

export function inWindow(windows: TimeWindow[], now: Date): boolean {
  const t = now.getTime();
  return windows.some((w) => w.start.getTime() <= t && t < w.end.getTime());
}

/** Earliest future boundary across windows (used for nextActionAt). */
export function nextBoundary(windows: TimeWindow[], now: Date): Date | null {
  const t = now.getTime();
  let best: number | null = null;
  for (const w of windows) for (const b of [w.start.getTime(), w.end.getTime()])
    if (b > t && (best === null || b < best)) best = b;
  return best === null ? null : new Date(best);
}
