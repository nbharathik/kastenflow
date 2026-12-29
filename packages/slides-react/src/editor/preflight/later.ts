// What changes in a report while somebody looks at it: mistakes found by trying the animations out, animations that were played, and rows
// that were put right. The report itself stays as the check made it.

import type { PreflightIssue, PreflightReport } from "./types.ts";

export interface Later {
  found: PreflightIssue[];
  /** The files of the animations that were played, so this computer knows them now. */
  played: string[];
  /** The ids of the issues that were put right. */
  settled: string[];
}

export const NOTHING_LATER: Later = { found: [], played: [], settled: [] };

export function withLater(report: PreflightReport, { found, played, settled }: Later): PreflightReport {
  if (found.length + played.length + settled.length === 0) return report;
  const stands = (issue: PreflightIssue): boolean => !settled.includes(issue.id) && !(issue.rule === "animation-unknown" && issue.file !== undefined && played.includes(issue.file));
  const known = new Set([...report.errors, ...report.warnings].map((issue) => issue.id));
  const more = found.filter((issue, i) => !known.has(issue.id) && found.findIndex((other) => other.id === issue.id) === i);
  return {
    ...report,
    errors: [...report.errors, ...more.filter((issue) => issue.severity === "error")].filter(stands),
    warnings: [...report.warnings, ...more.filter((issue) => issue.severity === "warning")].filter(stands),
  };
}
