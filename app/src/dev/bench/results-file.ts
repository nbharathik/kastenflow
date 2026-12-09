// Where a bench report is saved. Pure, so a test covers it; the Vite plugin
// in app/dev-bench.ts does the writing.

const SAFE = /^[a-z0-9-]{1,40}$/;

const two = (n: number) => String(n).padStart(2, "0");

/** `dev/perf/results/<YYYY-MM-DD>-<scenario>-<env>-<HHmmss>.json`, in local time; throws on an unsafe name. */
export function resultsFile(report: { scenario: unknown; env: unknown }, now: Date): string {
  const { scenario, env } = report;
  if (typeof scenario !== "string" || !SAFE.test(scenario)) throw new Error("Bad scenario name");
  if (typeof env !== "string" || !SAFE.test(env)) throw new Error("Bad env name");
  const day = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  const time = `${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}`;
  return `dev/perf/results/${day}-${scenario}-${env}-${time}.json`;
}
