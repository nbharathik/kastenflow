// What the check before a paper is handed in found, in words.

import type { PackFinding, PackReport } from "../types";

/** One thing to look at, in a sentence. */
export function said({ matter, what }: PackFinding): string {
  switch (matter) {
    case "missingFile":
      return `The file “${what}” is not in the document's folder`;
    case "citation":
      return `“${what}” is cited but is not in the references`;
    case "reference":
      return `Nothing has the label “${what}”`;
    case "todo":
      return `A note to yourself: “${what}”`;
    case "font":
      return `The font “${what}” comes from this computer. The publisher may not have it`;
  }
}

export const size = (bytes: number): string => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`);

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** What goes in: "7 files, 1.2 MB. 12 works of your references, the ones you cite." */
export function inside(report: PackReport): string {
  const all = report.files.reduce((sum, file) => sum + file.bytes, 0);
  return `${count(report.files.length, "file")}, ${size(all)}${report.cited > 0 ? `, and only the ${count(report.cited, "work")} you cite` : ""}`;
}

export { count };
