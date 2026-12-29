// Every picture of the app that the website (site/img), the README and the guides (docs/screenshots) show, light and dark, from the
// samples of the browser preview. One command takes them all, and writes them where they belong as WebP:
//
//   pnpm -C app build && pnpm --filter @kastenflow/web-viewer build
//   node scripts/product-shots.mjs [name ...] [--to folder]
//
// Names take only those pictures; `--to` writes all of them into one folder, to look at first. `--app` and `--viewer` name other
// folders with a build. The pictures of the talk and of the animation come from scripts/site-live.mjs. Needs Playwright with
// Chromium; CHROMIUM_PATH picks a browser already on the computer.

import { createReadStream, existsSync, mkdirSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";
import { openBrowser, writeWebp } from "./pictures/browser.mjs";
import { SHOTS } from "./pictures/shots.mjs";

const root = resolve(import.meta.dirname, "..");
const args = process.argv.slice(2);
const option = (name, usual) => {
  const at = args.indexOf(name);
  return at < 0 ? usual : args.splice(at, 2)[1];
};
const to = option("--to", null);
const builds = { app: option("--app", join(root, "app/dist")), viewer: option("--viewer", join(root, "packages/web-viewer/dist")) };
const unknown = args.filter((name) => !SHOTS.some((s) => s.name === name));
if (unknown.length) throw new Error(`no picture is called ${unknown.join(", ")}; there are ${SHOTS.map((s) => s.name).join(", ")}`);
const wanted = SHOTS.filter((s) => args.length === 0 || args.includes(s.name));
if (to) mkdirSync(to, { recursive: true });

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".wasm": "application/wasm", ".json": "application/json", ".webmanifest": "application/manifest+json" };

/** Serves a build to this computer only, on a port of its own. */
function serve(folder) {
  if (!existsSync(join(folder, "index.html"))) throw new Error(`${folder} has no build; see the top of this script`);
  const server = createServer((request, answer) => {
    const path = join(folder, normalize(decodeURIComponent(new URL(request.url, "http://localhost").pathname)));
    const file = existsSync(path) && statSync(path).isDirectory() ? join(path, "index.html") : path;
    if (!file.startsWith(folder) || !existsSync(file)) return answer.writeHead(404).end();
    answer.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
    createReadStream(file).pipe(answer);
  });
  return new Promise((done) => server.listen(0, "127.0.0.1", () => done({ url: `http://localhost:${server.address().port}`, close: () => server.close() })));
}

const layout = (place) => ({
  layout: { panes: [{ id: "p1", tabs: [{ id: "t1", place, back: [], forward: [], pinned: false }], active: "t1" }], focus: "p1", closed: [] },
  stack: [],
  stackOpen: false,
});

/** The app on its samples, with one place open. */
async function openApp(page, url, place, theme) {
  await page.addInitScript(([saved, theme]) => {
    if (sessionStorage.getItem("shot")) return;
    sessionStorage.setItem("shot", "1");
    localStorage.clear();
    // A new installation, not one an earlier version left its tabs in.
    localStorage.setItem("kasten.prefs.version", "99");
    localStorage.setItem("kasten.layout", JSON.stringify(saved));
    localStorage.setItem("kasten.theme", theme);
    localStorage.setItem("kasten.recent", JSON.stringify(["library/seaside-trip.md", "projects/photo-organiser/boards/brainstorm.canvas", "library/zettelkasten-method.md"]));
  }, [layout(place), theme]);
  await page.goto(`${url}/?samples=dev`);
  await page.getByRole("navigation", { name: "Sidebar" }).waitFor({ timeout: 30000 });
}

async function openViewer(page, url) {
  await page.goto(url);
  await page.getByRole("button", { name: "Look around with sample notes" }).click();
}

/** A tall picture on a wide ground, so that it stands beside the wide ones of the README's gallery. */
const wide = (picture, theme) => `<body style="margin:0;height:100vh;overflow:hidden;display:grid;justify-items:center;background:${theme === "dark" ? "#2a2a29" : "#e9e8e4"}">
  <img style="width:620px;margin-top:90px;border-radius:40px;box-shadow:0 0 0 12px ${theme === "dark" ? "#111" : "#fff"},0 24px 60px rgb(0 0 0/.3)" src="data:image/png;base64,${picture.toString("base64")}">`;

const servers = { app: null, viewer: null };
for (const kind of new Set(wanted.map((s) => (s.place ? "app" : "viewer")))) servers[kind] = await serve(resolve(builds[kind]));
const browser = await openBrowser();
const writer = await browser.newPage();
const problems = [];
for (const shot of wanted) {
  for (const theme of ["light", "dark"]) {
    const context = await browser.newContext({ viewport: shot.size, deviceScaleFactor: 2, colorScheme: theme, reducedMotion: "reduce", serviceWorkers: "block" });
    const page = await context.newPage();
    page.on("pageerror", (e) => problems.push(`${shot.name} ${theme}: ${e}`));
    try {
      if (shot.place) await openApp(page, servers.app.url, shot.place, theme);
      else await openViewer(page, servers.viewer.url);
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(800);
      await page.mouse.move(shot.size.width - 4, shot.size.height - 4);
      // A shot of another window, such as the presenter's, gives that one back.
      const shown = (await shot.then?.(page)) ?? page;
      await page.waitForTimeout(700);
      const name = `${shot.name}${theme === "dark" ? "-dark" : ""}.webp`;
      const picture = await shown.screenshot();
      console.log(await writeWebp(writer, picture, join(to ?? join(root, shot.folder), name), { width: shot.width }));
      if (shot.wide) {
        await writer.setViewportSize({ width: 1600, height: 1000 });
        await writer.setContent(wide(picture, theme));
        await writer.waitForFunction(() => document.images[0].complete);
        const file = join(to ?? join(root, "docs/screenshots"), name.replace(shot.name, shot.wide));
        console.log(await writeWebp(writer, await writer.screenshot(), file, { width: 1600 }));
      }
    } catch (e) {
      problems.push(`${shot.name} ${theme}: ${e.message.split("\n")[0]}`);
    }
    await context.close();
  }
}
await browser.close();
for (const server of Object.values(servers)) server?.close();
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
