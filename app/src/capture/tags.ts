/** The tags of `notes`, the most used first. */
export function tagsByUse(notes: readonly { tags: readonly string[] }[]): string[] {
  const uses = new Map<string, number>();
  for (const note of notes) for (const tag of note.tags) uses.set(tag, (uses.get(tag) ?? 0) + 1);
  return [...uses].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([tag]) => tag);
}
