import { describe, expect, test } from "vitest";

import { read } from "./read";
import { repair } from "./repair";
import { keyOf, results } from "./results";
import { namesOf } from "./names";
import type { Part } from "./types";

interface Ask {
  ask: string;
  good: string;
  sloppy: string;
  broken: string;
  expect: { kinds: string[]; sums?: Record<string, number> };
}

const asks = Object.entries(import.meta.glob<Ask>("../../../../../fixtures/widgets/asks/*.json", { eager: true, import: "default" })).map(([path, ask]) => ({ ...ask, name: path.replace(/^.*\/|\.json$/g, "") }));

const TODAY = "2026-12-20";
const every = (part: Part): Part[] => [part, ...part.parts.flatMap(every)];

/** Reads what was repaired: it has to be drawable without a single note. */
function drawn(source: string): Part {
  const { part, problems } = read(source);
  expect(problems).toEqual([]);
  return part!;
}

function valueOf(source: string, name: string): unknown {
  const root = drawn(source);
  const found = results(root, new Map(), TODAY);
  return found.byPath.get(keyOf(namesOf(root).get(name)?.path ?? [-1]));
}

const widget = (text: string) => repair(`\`\`\`widget\n${text}\n\`\`\``)?.source;

describe.each(asks)("$name", ({ good, sloppy, broken, expect: wanted }) => {
  test.each([
    ["good", good],
    ["sloppy", sloppy],
  ])("%s", (_, answer) => {
    const found = repair(answer);
    expect(found).not.toBeNull();
    const root = drawn(found!.source);
    expect(every(root).map((part) => part.kind)).toEqual(wanted.kinds);
    for (const [name, value] of Object.entries(wanted.sums ?? {})) expect(valueOf(found!.source, name)).toEqual({ value: expect.closeTo(value, 6) as number });
    const said = `${found!.before} ${found!.after}`;
    expect(said).not.toMatch(/```|~~~|<think>/);
    expect(repair(`\`\`\`widget\n${found!.source}\n\`\`\``)?.source.trim()).toBe(found!.source.trim());
  });

  test("good stays as it is written", () => {
    const inner = /```widget\n([\s\S]*?)\n```/.exec(good)![1];
    expect(repair(good)?.source).toBe(inner);
  });

  test("broken", () => {
    const found = repair(broken);
    if (found) for (const part of every(drawn(found.source))) expect(`${part.kind}: ${part.title}`).not.toMatch(/Satur$|coun$|: $/);
    if (!/```/.test(broken)) expect(found).toBeNull();
  });

  test("while it streams in, there is never anything half written", () => {
    for (const answer of [good, sloppy]) {
      for (let end = 0; end < answer.length; end += 7) {
        const found = repair(answer.slice(0, end), { partial: true });
        if (found) drawn(found.source);
      }
    }
  });
});

describe("answers in other ways", () => {
  test.each([
    ["flat, without a dash", "box: Loan\nfield: Amount\nvalue: 200\nslider: Interest rate\nmax = 12\nvalue: 3%\nsum: Yearly\nformula: Amount * Interest rate / 100", "yearly", 6],
    ["parts under one that holds none", "slider: Hours\nmin: 0\nmax: 300\nvalue: 150\n- slider: Rate\n  value: 10\n- sum: Pay\n  formula: Hours * Rate", "pay", 1500],
    ["a list of parts in JSON", '[{"type":"slider","name":"hoursPerWeek","max":60,"value":40},{"type":"sum","title":"Year","formula":"hoursPerWeek * 52"}]', "year", 2080],
    ["inputs and outputs", '{"title":"BMI","inputs":[{"label":"Weight","unit":"kg","value":70},{"label":"Height","value":"175 cm"}],"outputs":[{"label":"Index","formula":"Weight / Math.pow(Height / 100, 2)"}]}', "index", 22.857142857142858],
    ["a question in the way of programs", "box\n- field: A\n  value: 5\n- sum: B\n  formula: $a >= 3 ? {A} ** 2 : 0", "b", 25],
    ["a slider that stands past its end", "box\n- slider: Steps\n  value: 8000\n- sum: Twice\n  formula: steps * 2", "twice", 16000],
  ])("%s", (_, text, name, value) => expect(valueOf(widget(text)!, name)).toEqual({ value: expect.closeTo(value, 6) as number }));

  test.each([
    ["a Markdown table", "table: Costs\n| What | Price |\n|------|-------|\n| Tent | €120 |\ntotal: sum", "table: Costs\ncolumns: What | Price\nrow: Tent | €120\ntotal: | sum"],
    ["labels and values apart", "chart: Hours\ntype: line\nlabels: [Mon, Tue]\ndata: [3, 4.5]", "chart: Hours\nas: line\nrow: Mon | 3\nrow: Tue | 4.5"],
    ["a day in words", "countdown: New Year\ndate: December 31, 2026", "countdown: New Year\nto: 2026-12-31"],
    ["zones", "clock: World\nzones:\n  - Tokyo: Asia/Tokyo\n  - name: Paris\n    timezone: Europe/Paris", "clock: World\nzone: Tokyo = Asia/Tokyo\nzone: Paris = Europe/Paris"],
    ["a question", "list: Due\nfilter: status: Doing\nperiod: week\nlimit: 5", "list: Due\nwhere: status = Doing\nwhen: this week\nlimit: 5"],
    ["ticked lines", "steps: Pack\n- Tent\n- Stove: the small one\n- [x] Rope", "steps: Pack\nstep: Tent\nstep: Stove: the small one\nstep: Rope\ndone: 3"],
    ["options on one line", "choice: Size\noptions: S, M, L\nselected: M", "choice: Size\noption: S\noption: M\noption: L\nvalue: M"],
  ])("%s", (_, text, source) => expect(widget(text)).toBe(source));

  test.each([
    "Steps:\n- do this\n- do that\n\nText: hello\nsize matters",
    "```js\nconst box = 1;\n```",
    "```python\nvalue: int = 3\n```",
    "```yaml\nname: CI\non: push\njobs:\n  build:\n    steps:\n      - run: x\n```",
    '```json\n{"name":"app","version":"1.0","scripts":{"build":"x"}}\n```',
    "",
    "```widget\n```",
    "[".repeat(5000),
  ])("no widget in %j", (answer) => expect(repair(answer)).toBeNull());

  test("a widget in a block of Markdown", () => expect(repair("````markdown\n```widget\ncounter: A\n```\n````")).toEqual({ source: "counter: A", before: "", after: "" }));

  test("remarks and unknown order stay when the form is right", () => {
    const source = "# mine\ncounter: A\n\ngoal: 3\nvalue: 1";
    expect(widget(source)).toBe(source);
  });
});
