// Writes fixtures/perf/long-page.md: a fixed page of 1,000 blocks for the typing
// benchmarks. The bytes never change between runs (a seeded generator, no dates).
//
//   node scripts/make-perf-fixtures.mjs          write the file
//   node scripts/make-perf-fixtures.mjs --check  exit 1 when the file on disk differs

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

export const TARGET = "fixtures/perf/long-page.md";
export const BLOCK_COUNT = 1000;

/** How many blocks of each kind; the sum is BLOCK_COUNT (60/15/8/5/4/4/2/2 percent). */
export const MIX = {
  paragraph: 600,
  list: 150,
  heading: 80,
  task: 50,
  quote: 40,
  code: 40,
  table: 20,
  callout: 20,
};

const WORDS =
  "note page vault link idea plan draft review quick small large steady clear simple window panel board card slide deck search index write read open close move merge split track watch build check keep save load show hide order pace frame paint scroll type pause light dark focus calm sharp shape north river stone garden paper pencil morning evening signal margin column row cell title body source target branch leaf anchor bridge harbor lantern".split(" ");

/** A small seeded generator, so every run draws the same numbers. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const between = (rand, min, max) => min + Math.floor(rand() * (max - min + 1));
const pick = (rand, list) => list[Math.floor(rand() * list.length)];

function words(rand, count) {
  const out = [];
  for (let i = 0; i < count; i++) out.push(pick(rand, WORDS));
  return out;
}

function sentence(rand, count) {
  const w = words(rand, count);
  w[0] = w[0][0].toUpperCase() + w[0].slice(1);
  return `${w.join(" ")}.`;
}

function paragraph(rand) {
  const w = words(rand, between(rand, 20, 80));
  if (rand() < 0.1) w.splice(between(rand, 0, w.length - 1), 0, `[[Project ${between(rand, 0, 99)}]]`);
  w[0] = w[0][0].toUpperCase() + w[0].slice(1);
  return `${w.join(" ")}.`;
}

function table(rand) {
  const head = words(rand, 3).map((w) => w[0].toUpperCase() + w.slice(1));
  const rows = [head, ["---", "---", "---"]];
  for (let r = 0; r < 3; r++) rows.push(words(rand, 3));
  return rows.map((cells) => `| ${cells.join(" | ")} |`).join("\n");
}

const BUILDERS = {
  paragraph,
  list: (rand) => `- ${sentence(rand, between(rand, 4, 14))}`,
  heading: (rand) => `${rand() < 0.5 ? "##" : "###"} ${sentence(rand, between(rand, 2, 5)).slice(0, -1)}`,
  task: (rand) => `- [${rand() < 0.3 ? "x" : " "}] ${sentence(rand, between(rand, 3, 10))}`,
  quote: (rand) => `> ${sentence(rand, between(rand, 8, 24))}`,
  code: (rand) => {
    const lines = [];
    for (let i = 0, n = between(rand, 3, 8); i < n; i++) lines.push(`const ${pick(rand, WORDS)}${i} = ${between(rand, 0, 999)};`);
    return `\`\`\`js\n${lines.join("\n")}\n\`\`\``;
  },
  table,
  callout: (rand) => `> [!${pick(rand, ["note", "tip", "warning", "info"])}] ${sentence(rand, between(rand, 2, 4)).slice(0, -1)}\n> ${sentence(rand, between(rand, 8, 20))}`,
};

/** The 1,000 blocks in a fixed shuffled order. */
export function blocks() {
  const rand = mulberry32(125);
  const kinds = [];
  for (const [kind, count] of Object.entries(MIX)) for (let i = 0; i < count; i++) kinds.push(kind);
  for (let i = kinds.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [kinds[i], kinds[j]] = [kinds[j], kinds[i]];
  }
  return kinds.map((kind) => ({ kind, text: BUILDERS[kind](rand) }));
}

export const FRONTMATTER = "---\nid: 01M5BENCH0PAGE000000000001\ntitle: Perf long page\ntype: page\n---\n";

/** The whole file: frontmatter, then the blocks separated by blank lines. */
export function generate() {
  return `${FRONTMATTER}${blocks().map((b) => b.text).join("\n\n")}\n`;
}

/** True when the text on disk is what the generator would write. */
export function matches(onDisk, expected = generate()) {
  return onDisk === expected;
}

function main() {
  const expected = generate();
  if (process.argv.includes("--check")) {
    const onDisk = existsSync(TARGET) ? readFileSync(TARGET, "utf8") : null;
    if (onDisk === null || !matches(onDisk, expected)) {
      console.error(`${TARGET} is missing or out of date. Run: node scripts/make-perf-fixtures.mjs`);
      process.exit(1);
    }
    console.log(`${TARGET} is up to date.`);
    return;
  }
  mkdirSync(dirname(TARGET), { recursive: true });
  writeFileSync(TARGET, expected);
  console.log(`Wrote ${TARGET} (${BLOCK_COUNT} blocks).`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
