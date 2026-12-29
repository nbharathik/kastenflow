// The blocks the preview answers with, where no model writes them: picked by
// words of the wish, so that asking for one can be tried.

const LOAN = `box: Loan calculator
- field: Amount
  value: 250000
  unit: €
- slider: Interest
  value: 3.5
  max: 12
  step: 0.1
  unit: %
- slider: Years
  value: 25
  min: 1
  max: 40
- sum: Monthly payment
  formula: payment(amount, interest / 100 / 12, years * 12)
  unit: €
  decimals: 2`;

const TIP = `box: Tip splitter
- field: Bill
  value: 64
  unit: €
- slider: Tip
  value: 10
  max: 30
  unit: %
- counter: People
  value: 4
  min: 1
- sum: Each pays
  formula: bill * (1 + tip / 100) / people
  unit: €
  decimals: 2`;

const PACKING = `steps: Packing list
step: Passport and tickets
step: Phone charger
step: Rain jacket
step: Toothbrush
step: A book for the train
done: 1`;

const TASKS = `chart: Open tasks by project
show: tasks
by: project`;

const newYear = (): string => `countdown: New year
to: ${new Date().getFullYear() + 1}-01-01`;

const PICKS: readonly (readonly [RegExp, string | (() => string)])[] = [
  [/\b(tip|bill|split\w*)\b/i, TIP],
  [/\b(loan|mortgage|interest|calculator)\b/i, LOAN],
  [/\b(pack\w*|check ?list|tick)\b/i, PACKING],
  [/\b(chart|graph|tasks?)\b/i, TASKS],
  [/\b(days until|countdown|days left)\b/i, newYear],
];

const NEEDS_CODE = /\b(game|snake|chess|sudoku|animation)\b/i;

const fenced = (source: string) => `\`\`\`widget\n${source.trimEnd()}\n\`\`\``;

/** The answer to a wish; `current` is the block it is about, if any. */
export function cannedBlock(wish: string, current = ""): string {
  if (NEEDS_CODE.test(wish)) return "needs code: a block has no moving parts of its own.";
  const found = PICKS.find(([words]) => words.test(wish))?.[1];
  if (found) return fenced(typeof found === "string" ? found : found());
  // Any other change is seen in the title: the preview does not understand the words.
  if (current.trim()) return fenced(current.replace(/^([^\n]*)/, "$1 (changed)"));
  return fenced(PACKING);
}

const ASKS = /\b(make|build|give|show|create|add)\b[^.?!]*\b(tip splitter|calculator|packing list|checklist|chart of|widget|block)\b/i;

/** The block a chat message asks for, as an answer; null when it asks for none. */
export function blockReply(text: string): string | null {
  return ASKS.test(text) ? `Here is one you can use right away. It is canned: this is the browser preview.\n\n${cannedBlock(text)}\n\nChange the values, then add it to a page.` : null;
}
