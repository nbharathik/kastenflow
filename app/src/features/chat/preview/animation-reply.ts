// The preview's answers when it is asked for an animation. No model answers there, so the programs are written here: a binary search, a
// pendulum whose first try has a mistake that is put right in the next round, and the asked words themselves for everything else. They
// are run, checked and shown exactly as a model's are.

import type { ChatRequest, WriteRequest } from "../types";

const ASKS = /(?:^|[^\w.])animat|\bmake (?:this|it) move\b/i;

/** Whether a message asks the preview for an animation. */
export const animationAsk = (request: Pick<ChatRequest, "text">): boolean => ASKS.test(request.text);

interface Canned {
  asked: RegExp;
  program: string;
  /** What is written the first time, with a mistake in it. */
  first?: string;
}

const SEARCH = `title("Looking for 23 in a sorted row");
description("Ten sorted numbers. The middle one is looked at and the half that cannot hold 23 is left out, until 23 is found.");
const list = [2, 5, 8, 12, 16, 23, 38, 56, 72, 91];
const line = cells(list, { size: 70, gap: 8, y: 270, fontSize: 26 });
let low = 0, high = list.length - 1, look = 0;

step("Ten numbers in order");
play(stagger(line.all.map((c) => fadeIn(c, { from: "bottom" })), 0.05));
const pointer = arrow([0, 160], [0, 222], { color: "accent2", thickness: 4 });
pointer.x = line.cell(4).x;
const says = text("", { y: 390, size: 28 });

while (low <= high) {
  const middle = Math.floor((low + high) / 2);
  const n = list[middle];
  step("Look at " + n);
  look++;
  if (look === 1) play(fadeIn(pointer));
  else play(pointer.to({ x: line.cell(middle).point()[0] }));
  says.text = n === 23 ? "23 is it. Found after " + look + " looks." : n < 23 ? n + " is too small: leave out the left part." : n + " is too large: leave out the right part.";
  play(fadeIn(says), line.cell(middle).to({ fill: n === 23 ? "good" : "accent2" }));
  if (n === 23) break;
  const out = line.all.slice(n < 23 ? low : middle, n < 23 ? middle + 1 : high + 1);
  play(...out.map((c) => c.to({ opacity: 0.25 })));
  if (n < 23) low = middle + 1;
  else high = middle - 1;
}
`;

const PENDULUM = `title("A pendulum you can swing");
description("A ball on a string swings from side to side. The length of the string can be changed.");
const long = slider("Length", { from: 120, to: 260, value: 200, step: 10 });
const swing = simulate({
  start: () => ({ angle: 0.6, v: 0 }),
  step: (s, dt) => {
    s.v -= (3000 / long.value) * Math.sin(s.angle) * dt;
    s.angle += s.v * dt;
  },
});
const nail = dot({ x: 480, y: 110, color: "muted" });
const ball = circle({ x: 480, y: 310, r: 28, color: "accent" });
line(nail, ball, { color: "muted", thickness: 3 });
always(() => {
  ball.x = 480 + Math.sin(swing.angle) * long.value;
  ball.y = 110 + Math.cos(swing.angle) * long.value;
});
`;

const CANNED: Canned[] = [
  { asked: /search/i, program: SEARCH },
  // The slider is called `long`; the first try asks for a `size` there is none of.
  { asked: /pendulum|swing/i, program: PENDULUM, first: PENDULUM.replace("3000 / long.value", "3000 / size.value") },
];

/** The words that were asked for, one after another. */
function ofWords(asked: string): string {
  const words = asked.replace(/[^\p{L}\p{N}\s'-]/gu, " ").split(/\s+/).filter(Boolean).slice(0, 5);
  return `title("What you asked for");
description("The words of the request appear one after another.");
const words = column(${JSON.stringify(words.length ? words : ["Hello"])}.map((word) => text(word, { size: 34 })), { gap: 18, y: 290 });
step("The words");
play(stagger(words.children.map((word) => fadeIn(word, { from: "left" })), 0.3));
step("The first one matters");
play(indicate(words.children[0]));
`;
}

const cannedFor = (asked: string): Canned => CANNED.find((one) => one.asked.test(asked)) ?? { asked: /./, program: ofWords(asked) };

const ADDED = "// Added in the preview\n";
/** A change in the preview: one more step that says what was asked. */
function changed(program: string, asked: string): string {
  const before = program.split(ADDED)[0]!;
  const words = JSON.stringify(asked.replace(/\s+/g, " ").slice(0, 60));
  return `${before}${ADDED}step("As you asked");\nplay(fadeIn(text(${words}, { y: 500, size: 22, color: "accent" })));\n`;
}

/** What the preview's model answers to `write` for an animation. */
export function cannedAnimation({ instruction, program, check }: Pick<WriteRequest, "instruction" | "program" | "check">): string {
  const canned = cannedFor(instruction);
  const code = check ? canned.program : program ? changed(program, instruction) : (canned.first ?? canned.program);
  return `\`\`\`js\n${code}\`\`\``;
}

/** What the preview's chat answers. */
export function animationReply(asked: string): string {
  const { first, program } = cannedFor(asked);
  return `This is the **browser preview**, so no model answers here: the program is written beforehand, and it runs for real.\n\n\`\`\`animation\n${first ?? program}\`\`\`\n`;
}
