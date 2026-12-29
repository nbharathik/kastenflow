#!/usr/bin/env node
// The phone viewer from end to end in a real browser, as a person uses it on
// a phone: sign in, find and open a note, read it without a connection,
// capture online and offline, sign out and leave nothing behind. GitHub is
// the package's own stand-in, answered inside this program, so nothing goes
// to a network.
//
//   pnpm --filter @kastenflow/web-viewer build && node scripts/viewer-e2e.mjs [--shots <folder>]
//
// Needs Playwright with Chromium, from the project or a global install.

import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { createServer as createHttp } from "node:http";
import { createRequire } from "node:module";
import { extname, join, normalize } from "node:path";

import { checks, chromiumPath, loadPlaywright, root } from "./slides-e2e/lib.mjs";

const home = join(root, "packages/web-viewer");
const dist = join(home, "dist");
const shotsAt = process.argv.indexOf("--shots");
const shots = shotsAt > 0 ? process.argv[shotsAt + 1] : null;
const TOKEN = `github_pat_${"TESTONLY".repeat(9)}`;
const BASE = "/site/app/";

const playwright = await loadPlaywright();
if (!playwright) {
  console.error("Playwright is not installed. See the note at the top of this file.");
  process.exit(1);
}
if (!existsSync(join(dist, "index.html"))) {
  console.error("Build the viewer first: pnpm --filter @kastenflow/web-viewer build");
  process.exit(1);
}
if (shots) mkdirSync(shots, { recursive: true });

// The stand-in is TypeScript and takes the sample notes from a virtual module, so Vite reads it.
const vite = await import(createRequire(join(home, "package.json")).resolve("vite"));
const loader = await vite.createServer({ root: home, configFile: join(home, "vite.config.ts"), logLevel: "error", server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", optimizeDeps: { noDiscovery: true } });
const { sampleGitHub } = await loader.ssrLoadModule("/src/fake/sample.ts");
const hub = sampleGitHub(new Date());
hub.options.token = TOKEN;

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json", ".txt": "text/plain", ".wasm": "application/wasm" };
/** Makes the next page the server gives a new version. */
let newer = false;
const asked = [];
const server = createHttp((request, response) => {
  const { pathname } = new URL(request.url, "http://localhost");
  asked.push(pathname);
  const name = pathname.startsWith(BASE) ? normalize(pathname.slice(BASE.length) || "index.html") : "";
  const file = join(dist, name);
  if (!name || name.startsWith("..") || !existsSync(file)) return response.writeHead(404).end();
  let body = readFileSync(file);
  if (newer && name === "sw.js") body = Buffer.from(body.toString().replace(/("version":")/, "$1next-"));
  response.writeHead(200, { "content-type": TYPES[extname(name)] ?? "application/octet-stream" }).end(body);
});
await new Promise((ready) => server.listen(Number(process.env.VIEWER_PORT ?? 0), "127.0.0.1", ready));
const address = `http://127.0.0.1:${server.address().port}${BASE}`;

const { check, failed } = checks();
const browser = await playwright.chromium.launch({ executablePath: chromiumPath() });
const context = await browser.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, colorScheme: "light", permissions: [] });
const elsewhere = [];
const faults = [];
await context.route("**/*", async (route) => {
  const request = route.request();
  const url = request.url();
  if (url.startsWith(address) || url.startsWith("blob:") || url.startsWith("data:")) return route.fallback();
  if (!url.startsWith("https://api.github.com/")) {
    elsewhere.push(url);
    return route.abort();
  }
  const cors = { "access-control-allow-origin": "*", "access-control-expose-headers": "*", "access-control-allow-headers": "authorization, content-type, accept, if-none-match, x-github-api-version", "access-control-allow-methods": "*" };
  if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
  try {
    const answer = await hub.fetch(url, { method: request.method(), headers: request.headers(), body: request.postData() ?? undefined });
    const body = [204, 304].includes(answer.status) ? undefined : Buffer.from(await answer.arrayBuffer());
    await route.fulfill({ status: answer.status, headers: { ...Object.fromEntries(answer.headers), ...cors }, body });
  } catch {
    await route.abort("internetdisconnected");
  }
});
const page = await context.newPage();
const watch = (one) => {
  one.on("pageerror", (error) => faults.push(String(error)));
  one.on("console", (message) => message.type() === "error" && !/net::ERR|Failed to load resource/.test(message.text()) && faults.push(message.text()));
};
watch(page);

const shot = async (name) => {
  if (!shots) return;
  await page.waitForTimeout(260);
  await page.screenshot({ path: join(shots, `${name}.png`) });
};
const layer = () => page.locator(".layer[data-shown]").last();
const tab = (name) => page.locator(".tabs a", { hasText: name }).click();
const offline = async (yes) => {
  hub.offline = yes;
  await context.setOffline(yes);
};

try {
  await page.goto(address);
  await page.getByRole("heading", { name: "Your notes, on your phone" }).waitFor();
  await shot("01-welcome");

  // Signing in, first with a token that does not work.
  await page.getByRole("button", { name: "Connect to GitHub" }).click();
  await shot("02-token");
  await page.getByLabel("Token").fill(TOKEN.replace("TEST", "GONE"));
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await page.getByRole("alert").first().waitFor();
  check("a wrong token is refused in words", /token/i.test(await page.getByRole("alert").first().innerText()));
  await shot("03-wrong-token");
  await page.getByLabel("Token").fill(TOKEN);
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  const box = page.locator(".capture textarea");
  await box.waitFor();
  check("after signing in the cursor is in the capture box", await box.evaluate((element) => document.activeElement === element));
  await shot("04-capture");

  // Find and open a note.
  await tab("Notes");
  await layer().getByText("How far is the horizon?").first().waitFor();
  await shot("05-notes");
  await tab("Search");
  await page.getByLabel("Search your notes").fill("horizon lighthouse");
  await layer().locator(".results a").first().waitFor();
  await shot("06-search");
  await layer().locator(".results a", { hasText: "How far is the horizon?" }).click();
  await layer().locator("article .page table").waitFor();
  await layer().locator(".katex").first().waitFor();
  check("the note shows its picture", await layer().locator("figure img").first().evaluate((image) => image.decode().then(() => /^(?:blob|data):/.test(image.src))));
  const alone = await context.newPage();
  await alone.goto(await layer().locator("figure img").first().getAttribute("src"));
  check("a drawing opened alone belongs to no origin", (await alone.evaluate(() => self.origin)) === "null");
  await alone.close();
  await shot("07-note");
  await layer().locator(".scroller").evaluate((element) => element.scrollTo(0, 560));
  await shot("08-note-further");
  await page.goBack();
  await layer().locator(".results").waitFor();
  await page.waitForTimeout(500);
  check("after going back the list stands in its place", (await layer().boundingBox()).x === 0);
  check("Back leads to the search with its words", (await page.getByLabel("Search your notes").inputValue()) === "horizon lighthouse");
  await tab("Journal");
  await shot("09-journal");
  await layer().locator(".days a").first().click();
  await layer().getByText("herons").waitFor();
  await shot("10-day");
  await page.goBack();
  await tab("Tasks");
  await layer().getByText("Pack for the").waitFor();
  await shot("11-tasks");

  // Capture with a connection: a thought and a journal line.
  await tab("Quick note");
  const before = hub.commits.length;
  await box.fill("A thought from the phone\nwith a second line");
  await page.getByRole("button", { name: "Save" }).click();
  await page.waitForFunction(() => document.querySelector(".capture textarea").value === "");
  await page.getByRole("radio", { name: "Journal today" }).click();
  await box.fill("A line for the journal");
  await page.keyboard.press("Control+Enter");
  await waitUntil(() => hub.commits.length === before + 2);
  const made = hub.commits.slice(before).map((commit) => commit.path);
  check("both became new files of their own", made.every((path) => /^inbox\/web\/\d{4}-\d\d-\d\d-\d{6}-[0-9A-Z]{26}\.md$/.test(path)), made.join(", "));
  check("the journal line says its day", /\njournal: \d{4}-\d\d-\d\d\n/.test(hub.read(made[1])));
  await shot("12-captured");

  // Two quick taps save once.
  await page.getByRole("radio", { name: "Inbox" }).click();
  await box.fill("Tapped twice");
  await page.getByRole("button", { name: "Save" }).dblclick();
  await waitUntil(() => hub.commits.length === before + 3);
  await page.waitForTimeout(500);
  check("two quick taps on Save make one note", hub.commits.length === before + 3);

  // A note GitHub refuses holds up no other, and can be put right.
  hub.fail({ on: "PUT", status: 409, message: "Repository rule violations found" });
  await box.fill("The key to the harbour is 1234");
  await page.getByRole("button", { name: "Save" }).click();
  await layer().getByText("Not sent").waitFor();
  await box.fill("Sent all the same");
  await page.getByRole("button", { name: "Save" }).click();
  await waitUntil(() => hub.commits.length >= before + 4);
  await waitUntil(() => hub.commits.length === before + 5);
  check("a refused note holds up no other, and is tried again", true);

  // A file that is no note is found by its name.
  await tab("Search");
  await page.getByLabel("Search your notes").fill("tool use");
  await layer().getByText("Slides", { exact: true }).waitFor();
  check("slides in the library are found by name", true);
  check("nothing that draws slides is loaded before a deck is opened", !asked.some((path) => path.includes("/deck/")));
  await layer().getByText("Slides", { exact: true }).click();
  const slides = page.frameLocator(".deck-frame iframe");
  await layer().getByText(/^1 of \d+$/).waitFor({ timeout: 30_000 });
  await slides.locator("section").first().locator(".slide").waitFor();
  check("a deck says what is on its slides", (await layer().locator(".outline li").count()) === (await slides.locator("section").count()));
  await page.waitForTimeout(600);
  await shot("20-deck");
  await layer().getByRole("button", { name: "The next slide" }).click();
  await layer().getByText(/^2 of \d+$/).waitFor();
  await layer().getByRole("button", { name: "As large as the screen" }).click();
  await shot("21-deck-large");
  await page.setViewportSize({ width: 780, height: 390 });
  await page.waitForTimeout(500);
  const whole = await layer().locator(".deck-frame").boundingBox();
  check("a large slide fills the screen", whole.x === 0 && whole.y === 0 && whole.width === 780 && whole.height === 390, JSON.stringify(whole));
  check("turning the phone keeps the slide", await layer().getByText(/^2 of \d+$/).isVisible());
  await shot("22-deck-turned");
  await page.setViewportSize({ width: 390, height: 780 });
  await page.keyboard.press("Escape");
  await page.goBack();
  await page.getByLabel("Search your notes").fill("");
  await tab("Quick note");

  // Two tabs with a thought each: closing one leaves the other's alone.
  const second = await context.newPage();
  watch(second);
  await second.goto(address);
  await second.locator(".capture textarea").waitFor();
  await page.bringToFront();
  await box.fill("Long thought in tab one");
  await page.waitForTimeout(300);
  await second.close();
  await page.reload();
  await box.waitFor();
  await page.waitForFunction(() => document.querySelector(".capture textarea").value !== "");
  check("closing another tab leaves what is typed here", (await box.inputValue()) === "Long thought in tab one");
  await box.fill("");
  const sofar = hub.commits.length;

  // Without a connection: the page opens, the note reads, a capture waits.
  await page.waitForFunction(() => navigator.serviceWorker.ready.then(() => navigator.serviceWorker.controller !== null || true));
  await waitUntil(async () => (await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async (name) => (await (await caches.open(name)).keys()).length))).reduce((a, b) => a + b, 0))) > 25);
  await offline(true);
  await page.reload();
  await box.waitFor();
  await tab("Notes");
  await layer().getByText("How far is the horizon?").first().click();
  await layer().locator("article .page table").waitFor();
  await layer().locator(".katex").first().waitFor();
  check("a note reads without a connection after a reload", await layer().locator("figure img").first().evaluate((image) => image.decode().then(() => true)));
  await shot("13-offline-note");
  await page.goBack();
  await shot("14-offline-notes");
  await tab("Quick note");
  await box.fill("Written on the train");
  await page.getByRole("button", { name: "Save" }).click();
  await layer().getByText("Waiting to send").first().waitFor();
  await shot("15-waiting");
  await page.reload();
  await layer().getByText("Waiting to send").first().waitFor();
  check("what waits is still there after the page was closed", true);
  await offline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await waitUntil(() => hub.commits.length === sofar + 1);
  await page.waitForTimeout(600);
  check("it is sent once", hub.commits.length === sofar + 1 && /Written on the train/.test(hub.read(hub.commits.at(-1).path)));

  // A change on GitHub shows after a look.
  hub.set("inbox/from-the-computer.md", `---\ntitle: Written on the computer\ntype: page\ncreated: ${new Date().toISOString()}\n---\nHello\n`);
  await tab("Notes");
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await layer().getByText("Written on the computer").waitFor();
  check("a new note from the computer arrives", true);

  // Shared from another app: a form post, as the browser sends it.
  await page.goto("about:blank");
  await page.setContent(`<form method="post" action="${address}share"><input name="title" value="Harbour times"><input name="text"><input name="url" value="https://example.com/harbour"></form>`);
  await page.evaluate(() => document.forms[0].submit());
  await box.waitFor();
  const shared = page.getByRole("region", { name: "Shared with you" });
  await shared.getByText("https://example.com/harbour").waitFor();
  check("a shared link waits beside the note box", (await box.inputValue()) === "");
  await shot("16-shared");
  await shared.getByRole("button", { name: "Add" }).click();
  await shared.waitFor({ state: "detached" });
  check("it goes into the box when asked", /https:\/\/example\.com\/harbour/.test(await box.inputValue()), await box.inputValue());
  check("its words are in no address", !page.url().includes("harbour") && !asked.some((path) => /harbour/i.test(path)));
  await box.fill("");

  // A new version of the page waits until it is asked for.
  newer = true;
  await page.evaluate(() => navigator.serviceWorker.getRegistration().then((kept) => kept.update()));
  await page.getByText("A new version is ready.").waitFor();
  await shot("17-update");
  await Promise.all([page.waitForEvent("load"), page.getByRole("button", { name: "Update" }).click()]);
  await box.waitFor();
  check("the update is taken and the notes are still there", (await page.evaluate(async () => (await caches.keys()).length)) === 1);

  // Signing out: a warning, then nothing is left.
  await offline(true);
  await box.fill("Never sent");
  await page.getByRole("button", { name: "Save" }).click();
  await layer().getByText("Waiting to send").first().waitFor();
  const other = await context.newPage();
  watch(other);
  await other.goto(address);
  await other.locator(".capture textarea").waitFor();
  await page.bringToFront();
  await page.getByRole("link", { name: "Settings" }).first().click();
  await layer().getByRole("heading", { name: "Text size" }).waitFor();
  await shot("18-settings");
  await page.getByRole("button", { name: /Sign out/ }).click();
  const ask = page.getByRole("dialog");
  check("signing out warns about what is not sent", /not on GitHub yet/.test(await ask.innerText()));
  await shot("19-sign-out");
  await ask.getByRole("button", { name: "Delete and sign out" }).click();
  await page.getByRole("heading", { name: "Your notes, on your phone" }).waitFor();
  await other.getByRole("heading", { name: "Your notes, on your phone" }).waitFor();
  check("another tab is signed out as well", true);
  const left = await page.evaluate(async (token) => {
    const found = [];
    for (const { name } of await indexedDB.databases()) {
      const db = await new Promise((done, failed) => Object.assign(indexedDB.open(name), { onsuccess() { done(this.result); }, onerror: failed }));
      for (const table of db.objectStoreNames) {
        const all = await new Promise((done) => (db.transaction(table).objectStore(table).getAll().onsuccess = (event) => done(event.target.result)));
        if (all.length > 0) found.push(`${name}/${table}: ${all.length}`);
      }
      db.close();
    }
    for (const name of await caches.keys())
      for (const request of await (await caches.open(name)).keys()) {
        const text = await (await (await caches.open(name)).match(request)).text();
        if (request.url.includes("api.github.com") || text.includes(token)) found.push(request.url);
      }
    if (localStorage.length + sessionStorage.length > 0) found.push("storage");
    if (document.cookie) found.push("cookie");
    return found;
  }, TOKEN);
  check("nothing of the notes is left on the device", left.length === 0, left.join(", "));
  await offline(false);

  // Looking round without a token.
  await page.reload();
  const asksBefore = hub.log.length;
  await page.getByRole("button", { name: /Look around/ }).click();
  await box.waitFor();
  await tab("Notes");
  await layer().getByText("How far is the horizon?").first().waitFor();
  await shot("20-sample");
  check("the sample notes ask GitHub for nothing", hub.log.length === asksBefore);

  // Shown in somebody else's page, it does not start.
  const frame = await context.newPage();
  await frame.route("**/frame.html", (route) => route.fulfill({ contentType: "text/html", body: `<iframe src="${address}" width="300" height="400"></iframe>` }));
  await frame.goto(`${address}frame.html`).catch(() => undefined);
  await frame.frameLocator("iframe").getByText("Open this page by itself").waitFor();
  check("it does not run inside another page", true);

  check("the token was in no address", ![...asked, ...hub.log].some((line) => line.includes("github_pat")));
  check("nothing was asked of any other place", elsewhere.length === 0, elsewhere.join(", "));
  check("the page had no errors", faults.length === 0, faults.slice(0, 5).join(" | "));
} catch (error) {
  if (shots) await page.screenshot({ path: join(shots, "stopped-here.png") }).catch(() => undefined);
  check("the whole way through", false, `${error}\n${faults.join("\n")}`);
} finally {
  await browser.close();
  server.close();
  await loader.close();
}
process.exit(failed().length === 0 ? 0 : 1);

async function waitUntil(true_, most = 20_000) {
  const end = Date.now() + most;
  while (!(await true_())) {
    if (Date.now() > end) throw new Error(`waited too long for ${true_}`);
    await new Promise((ready) => setTimeout(ready, 100));
  }
}
