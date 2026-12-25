// The parts of the website that run: the small talk, made with the app's own web export, and one animation on a page of its own. Also
// the pictures that stand in their place until somebody starts them, the moving picture of the README and the card for links.
//
//   pnpm --filter @kasten-slides/dev build && cargo build -p slides-cli
//   pnpm -C app dev --port 1434
//   node scripts/site-live.mjs [url=http://localhost:1434]
//
// The talk is site/talk/pendulum.deck with its assets; the animation is a file of the gallery. What is written goes to site/live and
// site/img and is kept in the repository, because the website's own build has neither the `slides` program nor a browser. SLIDES names
// another `slides` program; CHROMIUM_PATH picks the browser.

import { execFileSync, spawn } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { openBrowser, writeWebp } from "./pictures/browser.mjs";
import { cardHtml } from "./pictures/card.mjs";

const root = resolve(import.meta.dirname, "..");
const base = process.argv[2] ?? "http://localhost:1434";
const slides = process.env.SLIDES ?? join(root, "target/debug/slides");
const talk = join(root, "site/talk/pendulum.deck");
const assets = join(root, "site/talk/assets");
const live = join(root, "site/live");
const img = join(root, "site/img");
mkdirSync(live, { recursive: true });

const browser = await openBrowser();
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
await page.goto(`${base}/?design=animations`);
await page.waitForFunction(() => window.animationTools);

// The still of each animation of the talk is drawn again, so it always belongs to its program.
for (const name of readdirSync(assets).filter((f) => f.endsWith(".animation.svg"))) {
  const path = join(assets, name);
  const text = readFileSync(path, "utf8");
  const drawn = await page.evaluate(async (text) => {
    const t = window.animationTools;
    const file = t.readAnimation(text);
    const check = await t.checkAnimation(file);
    if (!check.ok) throw new Error(t.sayCheck(check));
    const { still, settings } = await t.stillOf(file);
    return t.editAnimation(text, { still, settings });
  }, text);
  if (drawn !== text) writeFileSync(path, drawn);
  console.log(name);
}

// The wave, light and dark, on the site's own paper, and its picture.
const wave = readFileSync(join(root, "packages/animation/gallery/function-slider.animation.svg"), "utf8");
for (const [name, dark] of [["wave", false], ["wave-dark", true]]) {
  const html = await page.evaluate(
    async ({ wave, dark }) => {
      const t = window.animationTools;
      return t.standalonePage(t.readAnimation(wave), { theme: dark ? t.DARK : t.LIGHT, words: null });
    },
    { wave, dark },
  );
  writeFileSync(join(live, `${name}.html`), html);
  const shown = await browser.newPage({ viewport: { width: 1440, height: 810 } });
  // In a closed frame, as on the website, and on a page with an address: Chrome 159 stops at a closed frame in an empty page.
  await shown.goto(`${base}/capture.html`);
  await shown.setContent('<style>body{margin:0}iframe{border:0;width:100vw;height:100vh;display:block}</style><iframe sandbox="allow-scripts"></iframe>');
  await shown.evaluate((html) => (document.querySelector("iframe").srcdoc = html), html);
  await shown.waitForTimeout(3500);
  console.log(await writeWebp(page, await shown.screenshot({ omitBackground: true }), join(img, `${name}.webp`)));
  await shown.close();
}

// An animation as a film, for the README, where nothing can run.
const film = await page.evaluate(async (text) => {
  const t = window.animationTools;
  const { blob } = await t.filmOf(t.readAnimation(text), { kind: "gif", width: 800 });
  return new Promise((done) => Object.assign(new FileReader(), { onload: (e) => done(e.target.result.split(",")[1]) }).readAsDataURL(blob));
}, readFileSync(join(root, "packages/animation/gallery/unit-circle.animation.svg"), "utf8"));
writeFileSync(join(root, "docs/screenshots/animation.gif"), Buffer.from(film, "base64"));

const folder = mkdtempSync(join(tmpdir(), "talk-"));
// The page with the living animation is the app's own export. The program below makes the pictures: it plays nothing it was not allowed to.
const files = Object.fromEntries(readdirSync(assets).map((name) => [`assets/${name}`, readFileSync(join(assets, name), "utf8")]));
const made = await page.evaluate(([deck, files]) => window.animationTools.livingDeck(deck, files), [readFileSync(talk, "utf8"), files]);
for (const said of made.warnings) console.log(said);
if (!made.html.includes("data-ks-animation=")) throw new Error("The animation of the talk is only a picture.");
writeFileSync(join(live, "talk.html"), made.html);
execFileSync(slides, ["export", talk, "-o", join(folder, "slide.png"), "--scale", "2"], { stdio: "inherit" });
const pictures = readdirSync(folder).sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
for (const [i, file] of pictures.entries()) {
  const png = readFileSync(join(folder, file));
  if (i === 0) console.log(await writeWebp(page, png, join(img, "talk.webp"), { width: 1600 }));
  console.log(await writeWebp(page, png, join(img, `talk-${i + 1}.webp`), { width: 400 }));
}

// The same talk in the editor, and in the presenter's window. The program serves a copy, so that nothing here changes the talk.
cpSync(join(root, "site/talk"), join(folder, "talk"), { recursive: true });
const port = 5617;
const served = spawn(slides, ["dev", join(folder, "talk"), "--port", String(port)], { stdio: "ignore" });
try {
  for (const theme of ["light", "dark"]) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: theme, reducedMotion: "reduce" });
    const editor = await context.newPage();
    for (let tries = 0; tries < 20; tries++) if (await editor.goto(`http://127.0.0.1:${port}/`).then(() => true, () => editor.waitForTimeout(300).then(() => false))) break;
    await editor.getByText("What keeps a pendulum").first().click();
    await editor.locator(".ks-fs-frame").nth(2).waitFor();
    await editor.locator(".ks-fs-frame").nth(2).click();
    await editor.waitForTimeout(2500);
    console.log(await writeWebp(page, await editor.screenshot(), join(img, `slides${theme === "dark" ? "-dark" : ""}.webp`), { width: 1600 }));
    if (theme === "light") {
      const opened = context.waitForEvent("page");
      await editor.getByRole("button", { name: "Ways to present" }).click();
      await editor.getByRole("menuitem", { name: /presenter view/i }).click();
      const presenter = await opened;
      await presenter.setViewportSize({ width: 1280, height: 800 });
      await presenter.waitForTimeout(5000);
      await presenter.getByRole("button", { name: "OK", exact: true }).click({ timeout: 2000 }).catch(() => {});
      await presenter.waitForTimeout(500);
      console.log(await writeWebp(page, await presenter.screenshot(), join(img, "presenter.webp"), { width: 1600 }));
    }
    await context.close();
  }
} finally {
  served.kill();
}
rmSync(folder, { recursive: true, force: true });

const card = await browser.newPage({ viewport: { width: 1280, height: 640 } });
await card.goto(`${base}/?design=animations`);
await card.evaluate((html) => (document.documentElement.innerHTML = html), cardHtml(root));
await card.waitForTimeout(500);
await card.screenshot({ path: join(root, "docs/brand/social-preview.png") });
await browser.close();
