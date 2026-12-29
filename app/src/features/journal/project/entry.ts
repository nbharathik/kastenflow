// The timed line that a widget's button adds to a day of a journal.

/** `- 14:30 Fixed the sort`: one entry, stamped with the local time. */
export function timedLine(text: string, now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `- ${pad(now.getHours())}:${pad(now.getMinutes())} ${text.trim().replace(/\s*\r?\n\s*/g, " ")}`;
}
