// The place under a field for what was understood. The row itself comes with
// the reader, after the first paint.

import type { ThoughtField } from "./use-thought";

export interface RowProps {
  field: ThoughtField;
  /** A web address alone is kept as its page. */
  clips?: boolean;
  className?: string;
}

export function ThoughtRow(props: RowProps) {
  const Row = props.field.code?.UnderstoodRow;
  return Row ? <Row {...props} /> : null;
}
