// Whether everybody can use it: a real Chromium opens every view of the browser
// preview in light, dark, forced colours (Windows High Contrast) and with all of
// "Easy to read" on, in a usual window and in one at 200%, and lists what somebody who sees little, listens or
// uses no mouse would stumble over. Start a preview first:
//
//   pnpm -C app dev --port 1420
//   node scripts/easy-e2e.mjs [http://localhost:1420] [--only light,dark,forced,easy] [--size wide|half] [--screen "Go to Tasks"] [--save]
//
// The counts are kept in scripts/easy-e2e/counts.json and may only go down: the
// exit code is 1 when a kind has more than before, and --save writes the new
// ones when none has. Each different thing is counted once, however many rows it
// stands in. Needs Playwright with Chromium (`npm install -g playwright`,
// `npx playwright install chromium`); it is not a project dependency.

import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { lookOver, nameless, ring } from "./easy-e2e/look.mjs";
import { command } from "./keyboard-e2e/walk.mjs";
import { chromiumPath, loadPlaywright } from "./slides-e2e/lib.mjs";

const COUNTS = join(import.meta.dirname, "easy-e2e", "counts.json");
/** What is counted, and what each means. */
const KINDS = {
  "no name": "a screen reader says only what kind of thing it is",
  "no state": "whether it is chosen is drawn and not told",
  "wrong role": "it can be pressed, and is not told as something to press",
  "no heading": "a view needs one heading of the first level",
  "hard to read": "words under 4.5:1 (3:1 when large)",
  "small to press": "under 24 px, beside another thing",
  "no ring": "Tab comes to it and nothing shows where",
  "cut off": "part of it lies outside the window or its box",
  "looks like the rest": "with the system's colours, what is chosen cannot be told from the rest",
  "far to the text": "Tab presses from the top of the window to the page's text",
};
const SCREENS = ["Page", "Go to Home", "Go to Inbox", "Journal", "Go to Tasks", "Go to Calendar", "Go to Projects", "Open project overview", "Go to All notes", "Go to Tag Database", "Go to Collections", "Go to Whiteboards", "Go to Slides", "Go to Skills", "Go to Highlights", "Go to References", "Open graph", "Go to Chat", "Go to Trash", "Go to History", "Go to Review", "New whiteboard", "New deck", "Settings", "Keyboard shortcuts"];

/** Settings → Appearance → Easy to read, with everything as far as it goes. */
const EASY = { contrast: "more", lineSpacing: "most", letterSpacing: "most", underlineLinks: true, roomyButtons: true };

const args = process.argv.slice(2);
const value = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const base = args.find((a) => a.startsWith("http")) ?? "http://localhost:1420";
const only = value("--only")?.split(",") ?? ["light", "dark", "forced", "easy"];
const sizes = { wide: { width: 1366, height: 768 }, half: { width: 683, height: 384 } };
const screens = value("--screen") ? [value("--screen")] : SCREENS;
const runs = only.flatMap((theme) => Object.keys(sizes).filter((s) => !value("--size") || s === value("--size")).map((size) => ({ theme, size })));

const playwright = await loadPlaywright();
if (!playwright) {
  console.error("Playwright is not installed: npm install -g playwright && npx playwright install chromium");
  process.exit(2);
}
const shots = mkdtempSync(join(tmpdir(), "easy-e2e-"));
const browser = await playwright.chromium.launch({ executablePath: chromiumPath() });
/** Each different line, and where it was seen. */
const lines = new Map();
const note = (line, seen) => lines.set(line, (lines.get(line) ?? new Set()).add(seen));
let farthest = 0;

async function walk({ theme, size }) {
  const context = await browser.newContext({ viewport: sizes[size], colorScheme: theme === "dark" ? "dark" : "light", forcedColors: theme === "forced" ? "active" : "none", reducedMotion: "reduce" });
  if (theme === "easy") await context.addInitScript((all) => localStorage.setItem("kasten.prefs", JSON.stringify({ ...JSON.parse(localStorage.getItem("kasten.prefs") ?? "{}"), ...all })), EASY);
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  const cdp = await context.newCDPSession(page);
  await page.goto(`${base}/?samples=dev`, { timeout: 120_000 });
  await page.waitForSelector(".ProseMirror", { timeout: 120_000 });
  // Left at 0, 0 the pointer rests at the edge where a folded sidebar comes out, and that would cover half of each view.
  await page.mouse.move(sizes[size].width - 4, sizes[size].height - 4);
  await page.waitForTimeout(1500);
  for (const screen of screens) {
    const seen = `${screen}, ${theme}, ${size}`;
    try {
      if (screen === "Page") {
        const { found, words } = await ring(page);
        for (const line of found) note(line, seen);
        farthest = Math.max(farthest, words ?? 99);
      } else {
        await command(page, screen);
        await page.waitForTimeout(900);
        if (/^New (?:whiteboard|deck)$/.test(screen)) {
          await page.keyboard.type("Looked over");
          await page.keyboard.press("Enter");
          await page.waitForSelector(screen === "New deck" ? ".ks-stage" : ".kasten-board");
          await page.waitForTimeout(1200);
        }
      }
      // A view whose code or lists are still coming has its heading in a moment; one that never gets one is counted.
      await page.waitForFunction(() => [...document.querySelectorAll("h1")].some((h) => h.checkVisibility()), undefined, { timeout: 8000 }).catch(() => {});
      for (const line of [...(await lookOver(page, theme === "forced")), ...(await nameless(page, cdp))]) note(line, seen);
      await page.screenshot({ path: join(shots, `${theme}-${size}-${screen.replace(/\W+/g, "-")}.png`) });
      // The rings are the same in every size.
      if (screen !== "Page" && size === "wide" && !/^New |Settings|shortcuts/.test(screen)) for (const line of (await ring(page, 60)).found) note(line, seen);
      if (/Settings|shortcuts/.test(screen)) await page.keyboard.press("Escape");
    } catch (error) {
      console.log(`  could not look at ${seen}: ${String(error).split("\n")[0]}`);
      process.exitCode = 1;
      await page.keyboard.press("Escape");
    }
  }
  await context.close();
}

const waiting = [...runs];
await Promise.all([1, 2, 3].map(async () => {
  for (let run = waiting.shift(); run; run = waiting.shift()) await walk(run);
}));
await browser.close();

const counts = Object.fromEntries(Object.keys(KINDS).map((kind) => [kind, [...lines.keys()].filter((l) => l.startsWith(`${kind}:`)).length]));
if (screens.includes("Page")) counts["far to the text"] = farthest;
const before = existsSync(COUNTS) ? JSON.parse(readFileSync(COUNTS, "utf8")) : {};
for (const [line, seen] of [...lines].sort(([a], [b]) => a.localeCompare(b))) console.log(`${line}  [${/^no (?:heading|name)/.test(line) ? [...new Set([...seen].map((s) => s.split(",")[0]))].join(", ") : `${[...seen][0]}${seen.size > 1 ? ` and ${seen.size - 1} more` : ""}`}]`);
console.log("");
let more = false;
for (const [kind, count] of Object.entries(counts)) {
  const was = before[kind];
  if (was !== undefined && count > was) more = true;
  console.log(`${String(count).padStart(4)}  ${kind}: ${KINDS[kind]}${was === undefined ? "" : was === count ? "" : ` (was ${was})`}`);
}
console.log(`\nPictures: ${shots}`);
const whole = runs.length === 8 && screens === SCREENS;
if (more) {
  console.log("More than before.");
  process.exitCode = 1;
} else if (args.includes("--save")) {
  if (whole) writeFileSync(COUNTS, `${JSON.stringify(counts, null, 2)}\n`);
  else console.log("Only a whole run is saved.");
}
