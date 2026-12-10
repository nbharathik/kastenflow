// Small measuring tools for the bench harness: statistics, long tasks, frame
// times and the JS heap. Dev and bench builds only.

function sorted(values: readonly number[]): number[] {
  return [...values].sort((a, b) => a - b);
}

export function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const s = sorted(values);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? (s[mid] ?? 0) : ((s[mid - 1] ?? 0) + (s[mid] ?? 0)) / 2;
}

/** The value at or below which 95% of the values lie (nearest rank). */
export function p95(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const s = sorted(values);
  return s[Math.min(s.length - 1, Math.ceil(s.length * 0.95) - 1)] ?? 0;
}

export function worst(values: readonly number[]): number {
  return values.length === 0 ? 0 : Math.max(...values);
}

export interface Recorder<T> {
  start(): void;
  stop(): T;
}

/** Durations of long tasks between start and stop; empty where the observer is missing. */
export function longTasks(): Recorder<number[]> {
  let found: number[] = [];
  let observer: PerformanceObserver | null = null;
  return {
    start() {
      found = [];
      if (typeof PerformanceObserver === "undefined") return;
      try {
        observer = new PerformanceObserver((list) => found.push(...list.getEntries().map((e) => e.duration)));
        observer.observe({ type: "longtask" });
      } catch {
        observer = null;
      }
    },
    stop() {
      observer?.disconnect();
      observer = null;
      return found;
    },
  };
}

/** Times from one animation frame to the next between start and stop. */
export function frames(): Recorder<number[]> {
  let times: number[] = [];
  let on = false;
  let round = 0;
  return {
    start() {
      times = [];
      on = true;
      const mine = ++round;
      let last = performance.now();
      const tick = (now: number) => {
        if (mine !== round) return;
        times.push(now - last);
        last = now;
        if (on) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    },
    stop() {
      on = false;
      return times.slice(1);
    },
  };
}

/** Used JS heap in MB (Chromium only), else null. */
export function heapMb(): number | null {
  const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
  return memory ? memory.usedJSHeapSize / 1024 / 1024 : null;
}
