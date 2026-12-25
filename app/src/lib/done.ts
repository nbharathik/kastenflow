// Whether a note is finished, by its `status` or its `done` box: a finished one
// is never overdue. The core asks the same (`tag_query.rs`).

export function isDoneIn(props: Readonly<Record<string, unknown>>): boolean {
  const { status, done } = props;
  return (typeof status === "string" && /^(done|completed?|finished)$/i.test(status.trim())) || done === true || done === "true";
}
