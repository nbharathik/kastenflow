// Words in a drawing: how wide they are, about, and how they are cut.

/** The width of `text` at the 12 pixels a chart writes in; a little too wide rather than too narrow. */
export const widthOf = (text: string): number => [...text].reduce((sum, char) => sum + (/[ilj.,:;'|!()\sIft]/.test(char) ? 4.2 : /[mwMW%@]/.test(char) ? 10.5 : /[A-Z€]/.test(char) ? 8.4 : 7.2), 0);

/** `text`, cut with "…" when it is wider than `room`. */
export function cut(text: string, room: number): string {
  if (widthOf(text) <= room) return text;
  const chars = [...text];
  while (chars.length > 1 && widthOf(chars.join("")) > room - 9) chars.pop();
  return `${chars.join("").trimEnd()}…`;
}
