import type { Issue } from "@kasten-slides/wasm";

/**
 * How many errors and warnings lint found in the whole deck; what is merely worth a look (info) is in the Lint dialog only. The
 * title bar shows no count (the problems are listed in the Lint dialog and the export check, where a person asks for them), so
 * nothing draws this yet.
 */
export function countProblems(issues: ReadonlyMap<string, readonly Issue[]>): { error: number; warning: number } {
  const counts = { error: 0, warning: 0 };
  for (const list of issues.values()) {
    for (const issue of list) if (issue.severity === "error" || issue.severity === "warning") counts[issue.severity] += 1;
  }
  return counts;
}
