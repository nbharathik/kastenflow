// Checks every ready example of the animations and draws the picture in its file again, in the browser preview:
//
//   pnpm -C app dev --port 1434
//   node scripts/animation-gallery.mjs [url=http://localhost:1434] [name ...] [--sheets folder] [--films folder] [--dry]
//
// `--sheets` also writes the sheet of small pictures of each, `--films` a film of each kind this browser can make, and `--dry` leaves
// the files as they are. Ends with 1 when an example does not run or has something to put right. Needs Playwright with Chromium; a
// global install works too.

import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const args = process.argv.slice(2);
const option = (name) => {
  const at = args.indexOf(name);
  return at < 0 ? null : args.splice(at, 2)[1];
};
const [sheets, films] = [option("--sheets"), option("--films")];
const dry = args.includes("--dry") && args.splice(args.indexOf("--dry"), 1).length > 0;
const base = args[0]?.startsWith("http") ? args.shift() : "http://localhost:1434";
const folder = new URL("../packages/animation/gallery/", import.meta.url).pathname;
for (const place of [sheets, films]) if (place) mkdirSync(place, { recursive: true });

async function loadPlaywright() {
  try {
    return await import("playwright");
  } catch {
    const root = execSync("npm root -g").toString().trim();
    return createRequire(`${root}/`)("playwright");
  }
}
const { chromium } = await loadPlaywright();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
page.setDefaultTimeout(600_000);
page.on("pageerror", (e) => console.error(String(e)));
await page.goto(`${base}/?design=animations`);
await page.waitForFunction(() => window.animationTools);

const ids = args.length ? args : await page.evaluate(() => window.animationTools.GALLERY.map((g) => g.id));
let bad = 0;
for (const id of ids) {
  const path = join(folder, `${id}.animation.svg`);
  const text = readFileSync(path, "utf8");
  const result = await page.evaluate(
    async ({ text, films }) => {
      const t = window.animationTools;
      const as64 = async (blob) => {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let out = "";
        for (let i = 0; i < bytes.length; i += 32768) out += String.fromCharCode(...bytes.subarray(i, i + 32768));
        return btoa(out);
      };
      const file = t.readAnimation(text);
      const started = performance.now();
      const check = await t.checkAnimation(file);
      const checked = performance.now() - started;
      const out = { say: t.sayCheck(check), ok: check.ok, checked, sheet: check.sheet && (await as64(check.sheet)), films: [] };
      if (!check.error) {
        const { still, settings } = await t.stillOf(file);
        out.text = t.editAnimation(text, { still, settings });
      }
      for (const kind of films ? await t.filmKinds() : []) {
        const began = performance.now();
        const film = await t.filmOf(file, { kind, width: 960 });
        out.films.push({ kind, data: await as64(film.blob), seconds: film.seconds, took: performance.now() - began });
      }
      return out;
    },
    { text, films: Boolean(films) },
  );
  if (!result.ok) bad++;
  console.log(`${result.ok ? "good" : "LOOK"}  ${id} (${Math.round(result.checked)} ms)${result.ok ? "" : `\n${result.say.replace(/^/gm, "      ")}`}`);
  if (sheets && result.sheet) writeFileSync(join(sheets, `${id}.png`), Buffer.from(result.sheet, "base64"));
  for (const { kind, data, seconds, took } of result.films) {
    writeFileSync(join(films, `${id}.${kind}`), Buffer.from(data, "base64"));
    console.log(`      ${kind}: ${seconds.toFixed(1)} s of film in ${(took / 1000).toFixed(1)} s, ${Math.round((data.length * 0.75) / 1024)} KB`);
  }
  if (!dry && result.text && result.text !== text) writeFileSync(path, result.text);
}
await browser.close();
process.exit(bad ? 1 : 0);
