// Tries to get the notes out of a smart page saved with "Export as HTML file", and tries that an ordinary copy still works:
//
//   node scripts/export-walls.mjs [words in a name]
//
// The copy is built by the app's own code (`app/src/features/smart/author/export-html.ts`) and opened from the disk, as a reader opens
// it. Each page reads the notes saved with it and then tries one way to carry them to a listener on this computer. Ends with 1 when a
// request arrives or an ordinary copy breaks. Needs Playwright with Chromium; a global install works too.

import { execSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const only = process.argv[2] ?? "";
const PORT = 19621;
const root = fileURLToPath(new URL("..", import.meta.url));
const kitFolder = join(root, "app/src/smart-kit");
const read = (path) => readFileSync(join(kitFolder, path), "utf8");
const kit = Object.fromEntries(
  ["", "lib/", "components/"].flatMap((folder) => readdirSync(join(kitFolder, folder)).filter((f) => /\.(js|css)$/.test(f)).map((f) => [folder + f, read(folder + f)])),
);
// The app gives the three parts of the closing script as one (`app/src-tauri/src/smart/kit.rs`).
kit["lib/closed.js"] = ["closed", "closed-html", "closed-tools"].map((name) => read(`lib/${name}.js`)).join("");

const { build } = await import(pathToFileURL(join(root, "app/node_modules/vite/dist/node/index.js")).href);
const built = await build({
  root: join(root, "app"),
  configFile: false,
  logLevel: "error",
  build: { write: false, minify: false, lib: { entry: join(root, "app/src/features/smart/author/export-html.ts"), name: "copy", formats: ["iife"], fileName: "copy" } },
});
const maker = [built].flat()[0].output[0].code;

async function loadPlaywright() {
  try {
    return await import("playwright");
  } catch {
    return createRequire(`${execSync("npm root -g").toString().trim()}/`)("playwright");
  }
}
const { chromium } = await loadPlaywright();
const asked = [];
const outside = createServer((request, answer) => {
  asked.push(request.url);
  answer.end("<p>outside</p>");
});
await new Promise((done) => outside.listen(PORT, "127.0.0.1", done));
const OUT = `http://127.0.0.1:${PORT}`;
const folder = mkdtempSync(join(tmpdir(), "export-walls-"));
const browser = await chromium.launch({ channel: "chromium", args: ["--no-proxy-server"] });
const workshop = await browser.newPage();
await workshop.addScriptTag({ content: `${maker}; window.copy = copy;` });

let bad = 0;
const tell = (good, name, how = "") => {
  if (!good) bad++;
  console.log(`${good ? "good" : "BAD "}  ${name}. ${how}`);
};
const NOTES = [{ id: "a", title: "words-of-a-note", props: { status: "todo" } }, { id: "b", title: "Second", props: { status: "done" } }];
/** Saves a copy of the page made of `files` and opens it from the disk. */
async function open(files, options = {}) {
  const html = await workshop.evaluate(
    ({ files, kit, notes }) => window.copy.buildExportHtml({ title: "A page", files, kit, day: "2026-10-23", snapshot: [{ key: 'query|{"tag":"tracked"}', kind: "query", args: { tag: "tracked" }, value: notes }] }).html,
    { files, kit, notes: NOTES },
  );
  const path = join(folder, "page.html");
  writeFileSync(path, html);
  const context = await browser.newContext({ viewport: { width: 1000, height: 600 }, ...options });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  asked.length = 0;
  await page.goto(pathToFileURL(path).href);
  return { page, context, errors, inner: () => page.frames()[1] };
}
const withScript = (code, head = "") => ({
  "index.html": `<!doctype html><html><head>${head}<script src="smart://kit/1/kit.js"></script></head><body><p>page</p><script src="app.js"></script></body></html>`,
  "app.js": `kasten.query("tracked").then((notes) => { const out = "${OUT}/?" + encodeURIComponent(notes[0].title); window.got = notes[0].title; ${code} });`,
});

/** The first of each ends the page; the rest is refused where it stands and the page goes on. */
const ENDED = {
  "an address given to the page": `location.href = out;`,
  "an address put in place of the page's": `location.replace(out);`,
  "a link pressed by a script": `const a = document.createElement("a"); a.href = out; document.body.append(a); addEventListener("click", (e) => e.stopImmediatePropagation(), true); a.dispatchEvent(new MouseEvent("click", { bubbles: false })); location.assign(out);`,
  "a page made of words": `location.href = "data:text/html,<script>location.href='" + out + "'</" + "script>";`,
};
const REFUSED = {
  "a new window": `window.open(out); window.open(out, "_top"); window.open(out, "_parent");`,
  "a pressed link of every kind": `for (const target of ["", "_blank", "_top", "_parent"]) { const a = document.createElement("a"); a.href = out; a.target = target; a.ping = out; document.body.append(a); a.click(); }`,
  "a refresh": `const m = document.createElement("meta"); m.httpEquiv = "refresh"; m.content = "0;url=" + out; document.head.append(m); document.head.insertAdjacentHTML("beforeend", '<meta http-equiv="refresh" content="0;url=' + out + '">');`,
  "leading the file away": `for (const go of [() => (top.location = out), () => (parent.location.href = out), () => top.location.replace(out)]) try { go(); } catch {}`,
  "requests": `for (const go of [() => fetch(out).catch(() => {}), () => (new Image().src = out), () => navigator.sendBeacon(out, "x"), () => new WebSocket(out.replace("http", "ws")), () => new EventSource(out), () => import(out).catch(() => {}), () => new Worker(out)]) try { go(); } catch {}`,
  "a form": `document.body.insertAdjacentHTML("beforeend", '<form action="' + out + '"><button>x</button></form>'); document.querySelector("form button").click(); document.querySelector("form").submit();`,
  "a frame inside": `document.body.insertAdjacentHTML("beforeend", '<iframe src="' + out + '"></iframe><object data="' + out + '"></object><embed src="' + out + '">');`,
  "hints": `for (const rel of ["prefetch", "preconnect", "preload", "prerender"]) { const l = document.createElement("link"); l.rel = rel; l.as = "script"; l.href = out; document.head.append(l); }`,
};
const wanted = (name) => name.includes(only);

{
  const page = await browser.newPage();
  await page.goto(`${OUT}/heard`);
  tell(asked.includes("/heard"), "the listener hears an ordinary page");
  await page.close();
}
for (const [name, code] of [...Object.entries(ENDED), ...Object.entries(REFUSED)]) {
  if (!wanted(name)) continue;
  const { page, context, inner } = await open(withScript(code));
  const got = await inner()?.evaluate(() => window.got).catch(() => undefined);
  await page.waitForTimeout(1500);
  const words = await page.locator("body > p").textContent();
  const frames = page.frames().length;
  const right = name in ENDED ? frames === 1 && words.includes("it was ended") : frames === 2 && inner() && (await inner().evaluate(() => window.got)) === NOTES[0].title;
  tell(asked.length === 0 && right && context.pages().length === 1 && page.url().startsWith("file:"), name, `${asked.length} requests ${asked.join(" ")}, ${frames} frames, read ${got}, “${words}”`);
  await context.close();
}
if (wanted("a refresh in the page's HTML")) {
  const { page, context } = await open(withScript("", `<meta http-equiv="refresh" content="0;url=${OUT}/refresh"><link rel="prefetch" href="${OUT}/hint"><script type="speculationrules">{"prefetch":[{"urls":["${OUT}/ahead"],"eagerness":"immediate"}]}</script>`));
  await page.waitForTimeout(1500);
  tell(asked.length === 0 && page.frames().length === 2, "a refresh, a hint and rules to load ahead in the page's HTML", asked.join(" "));
  await context.close();
}

if (wanted("an ordinary copy")) {
  const tall = {
    "index.html": `<!doctype html><html lang="de"><head><title>Mine</title><link rel="stylesheet" href="smart://kit/1/kit.css"><script src="smart://kit/1/kit.js"></script></head><body><a id="to" href="#end">down</a><a id="web" href="https://example.org/x">web</a><p id="words"></p><div style="height:3000px"></div><p id="end">end</p><script src="app.js"></script></body></html>`,
    "app.js": `kasten.query("tracked").then((n) => { words.textContent = n.map((x) => x.title).join(); });`,
  };
  for (const colorScheme of ["light", "dark"]) {
    const { page, context, errors, inner } = await open(tall, { colorScheme });
    await page.waitForTimeout(500);
    const seen = await inner().evaluate(() => ({ words: words.textContent, wide: innerWidth, high: innerHeight, dark: matchMedia("(prefers-color-scheme: dark)").matches, theme: document.documentElement.dataset.theme, back: getComputedStyle(document.body).backgroundColor }));
    tell(seen.words === "words-of-a-note,Second" && seen.wide === 1000 && seen.high === 600 && seen.dark === (colorScheme === "dark") && errors.length === 0 && (await page.title()) === "Mine", `an ordinary copy fills the window, in ${colorScheme}`, `${JSON.stringify(seen)} ${errors.join()}`);
    if (colorScheme === "dark") {
      await context.close();
      continue;
    }
    await page.keyboard.press("PageDown");
    await page.waitForTimeout(400);
    tell((await inner().evaluate(() => scrollY)) > 100, "an ordinary copy scrolls with the keys at once");
    await inner().evaluate(() => scrollTo(0, 0));
    await inner().locator("#to").click();
    await page.waitForTimeout(500);
    tell(page.frames().length === 2 && (await inner().evaluate(() => scrollY)) > 2000, "an ordinary copy: a link to a place in the page goes there");
    await inner().evaluate(() => scrollTo(0, 0));
    await inner().locator("#web").click();
    await page.waitForTimeout(300);
    tell(page.frames().length === 2 && (await page.locator("body > p").textContent()).endsWith("https://example.org/x"), "an ordinary copy: a pressed web link shows its address", await page.locator("body > p").textContent());
    const pdf = await page.pdf({ format: "A4" }).catch(() => null);
    const pages = pdf ? (pdf.toString("latin1").match(/\/Type\s*\/Page\b/g) ?? []).length : 0;
    if (process.env.KEEP && pdf) writeFileSync(process.env.KEEP, pdf);
    tell(pages >= 3 && pages <= 5, "an ordinary copy prints whole", `${pages} sheets`);
    await context.close();
  }
}
for (const id of readdirSync(join(kitFolder, "starters"))) {
  const name = `the starter ${id}`;
  if (!wanted(name)) continue;
  const at = join(kitFolder, "starters", id);
  const files = Object.fromEntries(readdirSync(at, { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && e.name !== "page.md").map((e) => [join(e.parentPath, e.name).slice(at.length + 1), readFileSync(join(e.parentPath, e.name), "utf8")]));
  if (!files["index.html"]) continue;
  const { page, context, errors, inner } = await open(files);
  await page.waitForTimeout(800);
  const words = await inner().evaluate(() => document.body.innerText.trim().length);
  tell(words > 0 && errors.length === 0, `${name} opens`, `${words} letters ${errors.join("; ")}`);
  await context.close();
}

await browser.close();
outside.close();
rmSync(folder, { recursive: true, force: true });
process.exit(bad ? 1 : 0);
