// Measures a tag database's views in the browser preview, on 10,000 notes of
// which 3,000 are rows with eight properties: opening, scrolling, searching,
// filtering, sorting, writing a cell, dragging a card, the gallery, the
// timeline, a view in a page, and the memory of 20 visits. Run a preview build first:
//
//   pnpm -C app build && pnpm -C app preview --port 4173
//   node scripts/perf-tags.mjs [url=http://localhost:4173] [notes=10000] [rows=3000] [only=words,with,commas]
//
// Per step: `shown`, from the press to the frame with the new picture; `step`,
// the longest piece of work of the window's thread, drawing included, from the
// browser's own trace; `median` and `over16`, how the frames' work went; and
// `shift`, how far the page jumped. The preview's own vault runs on the same
// thread, where the app asks the core instead: with PERF_PROFILE=1 each step is
// also profiled, which slows it, and `code` says which functions the longest
// piece of work spent its time in, `within` with what they called, and `preview` how much of it was that vault
// (build with `vite build --minify false` to read the names).
// Needs Playwright with Chromium, a global install works too.

import { execSync } from "node:child_process";
import { createRequire } from "node:module";

const base = process.argv[2] ?? "http://localhost:4173";
const notes = Number(process.argv[3] ?? 10000);
const rows = Number(process.argv[4] ?? 3000);
const only = process.argv[5]?.split(",") ?? null;

async function loadPlaywright() {
  try {
    return await import("playwright");
  } catch {
    const root = execSync("npm root -g").toString().trim();
    return createRequire(`${root}/`)("playwright");
  }
}

let chromium;
try {
  ({ chromium } = await loadPlaywright());
} catch {
  console.error("Playwright is not installed: npm install -g playwright && npx playwright install chromium");
  process.exit(2);
}

const browser = await chromium.launch({ args: ["--enable-precise-memory-info"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.addInitScript(() => {
  if (!sessionStorage.getItem("perf")) {
    sessionStorage.setItem("perf", "1");
    localStorage.clear();
    localStorage.setItem("kasten.recent", JSON.stringify(["projects/p3/pages/n3.md"]));
  }
  window.__shift = 0;
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) window.__shift += e.value;
  }).observe({ type: "layout-shift", buffered: true });
  // From the next press, key or typed letter to the first frame in which `seen` holds.
  window.__until = (seen) =>
    new Promise((done) => {
      const test = new Function(`return ${seen}`);
      const begin = (event) => {
        for (const type of ["pointerdown", "keydown", "input"]) window.removeEventListener(type, begin, true);
        const from = event.timeStamp;
        const look = () => {
          if (test()) requestAnimationFrame(() => setTimeout(() => done(Math.round(performance.now() - from))));
          else if (performance.now() - from > 20000) done("timeout");
          else requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      };
      for (const type of ["pointerdown", "keydown", "input"]) window.addEventListener(type, begin, true);
    });
});

// The covers: photos as a phone makes them, one address each.
const photo = await (async () => {
  const maker = await browser.newPage();
  const data = await maker.evaluate(async () => {
    const canvas = new OffscreenCanvas(2400, 1600);
    const pen = canvas.getContext("2d");
    for (let i = 0; i < 4000; i++) {
      pen.fillStyle = `hsl(${(i * 47) % 360} 50% ${30 + (i % 50)}%)`;
      pen.fillRect((i * 97) % 2400, (i * 61) % 1600, 120, 90);
    }
    const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: "image/jpeg", quality: 0.8 })).arrayBuffer());
    let text = "";
    for (const b of bytes) text += String.fromCharCode(b);
    return btoa(text);
  });
  await maker.close();
  return Buffer.from(data, "base64");
})();
await page.route(/\/assets\/pic-\d+\.png/, (route) => route.fulfill({ body: photo, contentType: "image/jpeg" }));

const cdp = await page.context().newCDPSession(page);
const results = [];
const wanted = (name) => !only || only.some((word) => name.includes(word));

const profiled = Boolean(process.env.PERF_PROFILE);
if (profiled) {
  await cdp.send("Profiler.enable");
  await cdp.send("Profiler.setSamplingInterval", { interval: 200 });
}

/** Where the scripts of one piece of work spent their time: the functions with the most, and the preview's own vault. */
function spentIn({ nodes, samples, timeDeltas, startTime }, { from, ms }) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const parent = new Map(nodes.flatMap((n) => (n.children ?? []).map((child) => [child, n.id])));
  const vault = (id) => id !== undefined && (/preview/.test(byId.get(id).callFrame.url) || vault(parent.get(id)));
  const own = new Map();
  const whole = new Map();
  let preview = 0;
  let at = startTime;
  samples.forEach((id, i) => {
    at += timeDeltas[i];
    if (at < from || at > from + ms * 1000) return;
    const { functionName, lineNumber } = byId.get(id).callFrame;
    const took = (timeDeltas[i + 1] ?? 0) / 1000;
    const name = `${functionName || "(anonymous)"}:${lineNumber}`;
    own.set(name, (own.get(name) ?? 0) + took);
    if (vault(id)) preview += took;
    const seen = new Set();
    for (let up = id; up !== undefined; up = parent.get(up)) {
      const { functionName: called, lineNumber: line } = byId.get(up).callFrame;
      if (called) seen.add(`${called}:${line}`);
    }
    for (const one of seen) whole.set(one, (whole.get(one) ?? 0) + took);
  });
  const most = (times, count) => [...times].sort((a, b) => b[1] - a[1]).slice(0, count).map(([name, took]) => `${name} ${took.toFixed(1)}`);
  return { preview: Math.round(preview * 10) / 10, code: most(own, 14), within: most(whole, 80) };
}

/** Runs `run` under the browser's trace and gives the work of the window's thread. */
async function traced(run) {
  await page.evaluate(() => {
    window.__shift = 0;
  });
  if (profiled) await cdp.send("Profiler.start");
  await browser.startTracing(page, { categories: ["toplevel", "devtools.timeline", "blink.user_timing"] });
  const value = await run();
  await page.waitForTimeout(400);
  const profile = profiled ? (await cdp.send("Profiler.stop")).profile : null;
  const { traceEvents } = JSON.parse((await browser.stopTracing()).toString());
  // The page's own main thread: the one that ran its scripts.
  const mains = traceEvents.filter((e) => e.name === "thread_name" && e.args?.name === "CrRendererMain");
  const spent = (m) => traceEvents.filter((e) => e.name === "FunctionCall" && e.pid === m.pid && e.tid === m.tid).length;
  const main = mains.sort((a, b) => spent(b) - spent(a))[0];
  const mine = traceEvents.filter((e) => e.pid === main.pid && e.tid === main.tid && e.ph === "X");
  const tasks = mine.filter((e) => e.name.endsWith("RunTask")).map((e) => ({ from: e.ts, ms: e.dur / 1000 }));
  const worst = tasks.reduce((a, t) => (t.ms > a.ms ? t : a), { ms: 0, from: 0 });
  const inside = mine.filter((e) => e.ts >= worst.from && e.ts <= worst.from + worst.ms * 1000);
  const sum = (names) => Math.round(inside.filter((e) => names.includes(e.name)).reduce((n, e) => n + e.dur / 1000, 0));
  const busy = tasks.map((t) => t.ms).filter((ms) => ms > 1).sort((a, b) => a - b);
  return {
    value,
    ...(profile ? spentIn(profile, worst) : {}),
    step: Math.round(worst.ms * 10) / 10,
    of: { style: sum(["UpdateLayoutTree", "RecalculateStyles"]), layout: sum(["Layout"]), paint: sum(["Paint", "PrePaint", "Layerize"]) },
    median: Math.round((busy[Math.floor(busy.length / 2)] ?? 0) * 10) / 10,
    over16: busy.filter((ms) => ms > 16).length,
    over50: busy.filter((ms) => ms > 50).length,
    shift: Math.round((await page.evaluate(() => window.__shift)) * 1000) / 1000,
  };
}

async function measure(name, run) {
  if (!wanted(name)) return void (await run());
  const { value, ...rest } = await traced(run);
  const drawn = await page.evaluate(() => document.querySelectorAll(".kasten-tagdb *, .kasten-db-embed *").length);
  results.push({ name, ...(value === undefined ? {} : { shown: value }), ...rest, nodes: drawn });
  console.error(JSON.stringify(results.at(-1)));
}

/** Acts, and says how long it took until `seen` (an expression) held in a drawn frame. */
async function until(seen, act) {
  const wait = page.evaluate((s) => window.__until(s), seen);
  // The listeners are there before the press.
  await page.evaluate(() => 0);
  await act();
  return wait;
}

const frame = `document.querySelector(".kasten-tagdb")`;
const has = (selector, more = "") => `(() => { const all = document.querySelectorAll(${JSON.stringify(selector)}); return all.length > 0${more}; })()`;
const tab = (name) => page.getByRole("tablist", { name: "Views" }).getByRole("tab", { name, exact: true });
const settle = (ms = 900) => page.waitForTimeout(ms);

const SHOWS = {
  Table: has(".kasten-tagdb .kasten-table-row"),
  Board: has(".kasten-tagdb [data-card]"),
  List: has(".kasten-tagdb .kasten-pages [data-row]"),
  Gallery: has(".kasten-tagdb .kasten-page-card[data-row]"),
  Timeline: has(".kasten-tagdb [data-bar]"),
  Calendar: `${frame}?.querySelector(".kasten-cal, [class*=kasten-cal]") !== null`,
};

/** The middle of what `selector` names first. */
async function middle(selector) {
  const box = await page.locator(selector).first().boundingBox();
  return { x: box.x + box.width / 2, y: box.y + Math.min(box.height, 700) / 2 };
}

/** Turns the wheel over `at`, sixty times a second, and back. */
async function wheel(at, times, dx, dy) {
  await page.mouse.move(at.x, at.y);
  for (let i = 0; i < times; i++) {
    await page.mouse.wheel(dx, dy);
    await page.waitForTimeout(12);
  }
}

await page.goto(`${base}/?big=${notes}&tagged=${rows}`);
await page.getByRole("navigation", { name: "Sidebar" }).getByRole("treeitem", { name: "Project 0", exact: true }).waitFor({ timeout: 120000 });
await settle(3000);

/** Goes to the list of tags. */
async function toTags() {
  await page.keyboard.press("Control+k");
  await page.getByRole("dialog", { name: "Search and commands" }).waitFor();
  await page.keyboard.type("Tag Database");
  await settle(500);
  await page.keyboard.press("Enter");
  await page.locator(".kasten-tags-grid").waitFor({ timeout: 10000 });
  await settle(500);
}
await toTags();
const work = page.locator(".kasten-tags-grid button", { hasText: "#work" });

// How long the preview's own vault takes on this thread, to be taken off what the app would do.
await measure("open the tag, first time", () => until(SHOWS.Table, () => work.click()));
await settle();
await page.keyboard.press("Alt+ArrowLeft");
await page.locator(".kasten-tags-grid").waitFor();
await settle(500);
await measure("open the tag, again", () => until(SHOWS.Table, () => work.click()));
await settle();

const table = ".kasten-tagdb .kasten-table-scroll";
await measure("table: scroll", async () => wheel(await middle(table), 90, 0, 120));
await measure("table: fling", async () => wheel(await middle(table), 40, 0, 1500));
await page.evaluate((s) => document.querySelector(s).scrollTo(0, 0), table);
await settle(300);

/** Types in the view's search, letter by letter, then empties it. */
async function search(name, word) {
  await page.getByRole("button", { name: "Search in this view" }).first().click();
  const field = page.locator(".kasten-bar-search input");
  await field.waitFor();
  await settle(300);
  await measure(`${name}: type in Search`, () => page.keyboard.type(word, { delay: 90 }));
  await measure(`${name}: empty Search`, async () => {
    for (let i = 0; i < word.length; i++) await page.keyboard.press("Backspace", { delay: 60 });
  });
  await page.keyboard.press("Escape");
  await settle(300);
}
await search("table", "paper 1");

/** Saves the view as `change` makes it, as its bar does. */
const chip = (name) => page.locator(".kasten-bar-chips").getByRole("button", { name });
const more = page.locator(".kasten-bar").getByRole("button", { name: /^More/ }).first();

if (!only || only.some((o) => "table: sort filter".includes(o) || o.startsWith("table"))) {
  // Sorting by a header's menu.
  const header = page.locator(`${table} [role="columnheader"]`, { hasText: "due" }).first();
  await header.click();
  await settle(300);
  await measure("table: sort by a day", () => until(has(".kasten-bar-chips [data-sort]"), () => page.getByRole("menuitem", { name: /ascending|oldest|earliest/i }).first().click()));
  await settle();
  // Changing a filter: made first, then its value changed.
  await page.locator(".kasten-bar").getByRole("button", { name: "Filter", exact: true }).click();
  const panel = page.getByRole("dialog", { name: "Add a filter" });
  await panel.getByRole("combobox", { name: "Property" }).or(panel.getByRole("button", { name: /Property/ })).first().click();
  await page.getByRole("option", { name: "points" }).click();
  await panel.locator("input").last().fill("7");
  await measure("table: add a filter", () => until(`document.querySelector(".kasten-bar-count") !== null`, () => panel.getByRole("button", { name: "Add filter" }).click()));
  await settle();
  await measure("table: take a filter off", () => until(`document.querySelector(".kasten-bar-count") === null`, () => page.getByRole("button", { name: /^Remove the filter/ }).click()));
  await settle();
  await page.getByRole("button", { name: /^Remove the sort/ }).click();
  await settle();
}

await measure("table: write a cell", async () => {
  const cell = page.locator(`${table} .kasten-table-row`).nth(3).locator('[role="gridcell"]').nth(5);
  await cell.click();
  await settle(200);
  await page.keyboard.type("Nobody");
  return until(`[...document.querySelectorAll(".kasten-table-row")].some((r) => r.textContent.includes("Nobody"))`, () => page.keyboard.press("Enter"));
});
await settle();

for (const name of ["Board", "List", "Gallery", "Timeline", "Calendar"]) {
  await measure(`${name.toLowerCase()}: show`, () => until(SHOWS[name], () => tab(name).click()));
  await settle();
  if (name === "Board") {
    await measure("board: scroll a column", async () => wheel(await middle("[data-cards]"), 60, 0, 120));
    await page.evaluate(() => document.querySelector("[data-cards]").scrollTo(0, 0));
    await search("board", "paper 1");
    const from = await middle("[data-column] [data-card]");
    const drag = async () => {
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      for (let i = 0; i < 90; i++) {
        await page.mouse.move(from.x + i * 6, from.y + Math.sin(i / 8) * 180 + 160);
        await page.waitForTimeout(12);
      }
    };
    await measure("board: carry a card", drag);
    await measure("board: let it go", () => page.mouse.up());
    await settle();
  }
  if (name === "List") {
    await measure("list: scroll", async () => wheel(await middle(".kasten-tagdb .kasten-pages"), 90, 0, 120));
    await search("list", "paper 1");
  }
  if (name === "Gallery") {
    await measure("gallery: scroll", async () => wheel(await middle(".kasten-tagdb .kasten-pages"), 90, 0, 120));
    await search("gallery", "paper 1");
  }
  if (name === "Timeline") {
    const scroll = ".kasten-tl-scroll";
    await measure("timeline: scroll down", async () => wheel(await middle(scroll), 60, 0, 120));
    await measure("timeline: scroll across", async () => wheel(await middle(scroll), 60, 160, 0));
    await search("timeline", "paper 1");
    await measure("timeline: carry a bar", async () => {
      const at = await page.evaluate(() => {
        const box = document.querySelector(".kasten-tl-scroll").getBoundingClientRect();
        for (const bar of document.querySelectorAll("[data-bar]")) {
          const r = bar.getBoundingClientRect();
          if (r.width > 40 && r.left > box.left + 200 && r.right < box.right - 300 && r.top > box.top + 80 && r.bottom < box.bottom - 40) return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        }
        return null;
      });
      if (!at) return "no bar";
      await page.mouse.move(at.x, at.y);
      await page.mouse.down();
      for (let i = 0; i < 50; i++) {
        await page.mouse.move(at.x + i * 4, at.y);
        await page.waitForTimeout(12);
      }
      await page.mouse.up();
    });
    await settle();
  }
}
await tab("Table").click();
await settle();

if (wanted("in a page")) {
  await page.keyboard.press("Control+k");
  await page.getByRole("dialog", { name: "Search and commands" }).waitFor();
  await page.keyboard.type("Work in a page");
  await settle(800);
  await measure("in a page: open it", () => until(has(".kasten-db-embed-inner .kasten-table-row"), () => page.keyboard.press("Enter")));
  await settle();
  await measure("in a page: scroll the table", async () => wheel(await middle(".kasten-db-embed-inner .kasten-table-scroll"), 60, 0, 120));
  await page.locator(".kasten-page-editor .ProseMirror > p").first().click();
  await measure("in a page: write beside it", () => page.keyboard.type("some words to go with it", { delay: 60 }));
  await page.keyboard.press("Alt+ArrowLeft");
  await page.locator(".kasten-tagdb .kasten-table-row").first().waitFor();
  await settle();
}

if (wanted("memory")) {
  const used = async () => {
    for (let i = 0; i < 3; i++) await cdp.send("HeapProfiler.collectGarbage");
    await settle(200);
    const { usedSize } = await cdp.send("Runtime.getHeapUsage");
    const { nodes: dom, jsEventListeners } = await cdp.send("Memory.getDOMCounters");
    return { mb: Math.round(usedSize / 1e5) / 10, dom, jsEventListeners };
  };
  const after = [];
  for (let visit = 0; visit <= 20; visit++) {
    await page.keyboard.press("Alt+ArrowLeft");
    await page.locator(".kasten-tags-grid").waitFor();
    if (visit % 5 === 0) after.push({ visit, ...(await used()) });
    await work.click();
    await page.locator(".kasten-tagdb .kasten-table-row").first().waitFor();
    for (const name of ["Board", "Gallery", "Timeline", "Table"]) {
      await tab(name).click();
      await settle(120);
    }
  }
  results.push({ name: "memory over 20 visits", after });
}

console.log(JSON.stringify({ notes, rows, results, errors }, null, 2));
await browser.close();
