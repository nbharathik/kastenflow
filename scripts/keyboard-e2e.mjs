// The window with the keyboard only: a real Chromium goes through every menu,
// dialog and notice of the browser preview with Tab, the arrows, letters, Enter
// and Escape, in light, in dark and in a narrow window, and checks that the
// place is never lost. jsdom knows neither layout nor real focus, so the unit
// tests cannot see this. Start a preview first:
//
//   pnpm -C app dev --port 1420
//   node scripts/keyboard-e2e.mjs [http://localhost:1420] [--only light|dark|narrow] [--part menus|dialogs|notices|parts] [--screen "New deck"]
//
// Results are printed; the exit code is 1 when a check fails. Pictures go to a
// temporary folder whose name is printed. Needs Playwright with Chromium
// (`npm install -g playwright`, `npx playwright install chromium`); it is not a
// project dependency.

import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { checks, chromiumPath, loadPlaywright } from "./slides-e2e/lib.mjs";
import { at, command, heard, listen, press, toStart, until, walkScreen } from "./keyboard-e2e/walk.mjs";

const args = process.argv.slice(2);
const value = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const base = args.find((a) => a.startsWith("http")) ?? "http://localhost:1420";
const RUNS = {
  light: { theme: "light", size: { width: 1280, height: 800 } },
  dark: { theme: "dark", size: { width: 1280, height: 800 } },
  // Low as well: the long menus have to scroll by themselves here.
  narrow: { theme: "light", size: { width: 760, height: 480 } },
};
/** The screens whose menus are walked, by their palette command; the page comes first. */
const SCREENS = ["Go to Home", "Go to Inbox", "Journal", "Go to Tasks", "Go to Calendar", "Go to Projects", "Open project overview", "Go to All notes", "Go to Tags", "Go to Collections", "Go to Whiteboards", "Go to Slides", "Go to Highlights", "Go to References", "Open graph", "Go to Chat", "Go to Trash", "Go to History", "Go to Review", "New whiteboard", "New deck", "New page", "Show or hide the right panel"];
/** Palette commands that open a dialog. */
const DIALOGS = ["Move this page to…", "New page from a template…", "Add a starter kit…", "Add a paper…", "New collection…", "Keyboard shortcuts", "Settings", "Turn off slide numbers in every deck…", "Export a project…", "Compare papers…", "Set up backup", "Rename or merge a tag…"];
/** Those that open a view of their own: the keyboard goes into that view, and stays there when the dialog closes. */
const OWN_VIEW = new Set(["New collection…"]);

const playwright = await loadPlaywright();
if (!playwright) {
  console.error("Playwright is not installed: npm install -g playwright && npx playwright install chromium");
  process.exit(2);
}
const shots = mkdtempSync(join(tmpdir(), "keyboard-e2e-"));
const { check, failed } = checks();
const browser = await playwright.chromium.launch({ executablePath: chromiumPath() });

async function openWindow({ theme, size }) {
  const context = await browser.newContext({ viewport: size, colorScheme: theme });
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  // A view change cut short by the next one is not an error.
  page.on("pageerror", (error) => !/Transition was skipped/.test(error) && check("no error in the window", false, String(error).slice(0, 200)));
  await listen(page);
  await page.goto(base, { timeout: 300_000 });
  await page.waitForSelector(".ProseMirror", { timeout: 300_000 });
  await page.waitForTimeout(1000);
  return { context, page };
}

/** Every button that opens a menu or a small dialog, on the page and on each screen. */
async function menus(page, run) {
  const done = new Set();
  const one = value("--screen");
  if (!one) await walkScreen(page, "Page", done, check);
  for (const screen of one ? [one] : SCREENS) {
    await command(page, screen);
    await page.waitForTimeout(700);
    // An empty day is there to be written in: its text takes the keyboard as soon as it has loaded.
    if (screen === "Journal") await page.waitForFunction(() => document.activeElement?.matches(".ProseMirror"));
    if (/^New (?:whiteboard|deck)$/.test(screen)) {
      // Its name is asked for first.
      await until(page, (n) => n.name === "Title", 20_000);
      await page.keyboard.type("Walked through");
      await press(page, "Enter");
      await page.waitForSelector(screen === "New deck" ? ".ks-stage" : ".kasten-board");
      await page.waitForTimeout(1000);
    }
    await page.screenshot({ path: join(shots, `${run}-${screen.replace(/\W+/g, "-")}.png`) });
    await walkScreen(page, screen, done, check);
  }
}

/** Every dialog the palette opens: the focus goes in, Tab stays in, one Escape closes it, and the focus is back. */
async function dialogs(page, run) {
  await press(page, "F6");
  for (const name of DIALOGS) {
    const before = await until(page, (n) => !n.lost && !n.popup);
    await command(page, name);
    // The palette is a dialog too: wait for the next one.
    const inIt = await until(page, (n) => /dialog/.test(n.popup?.role ?? "") && n.popup.name !== "Search and commands" && n.popup.opacity === "1", 10_000);
    const wrong = [];
    if (inIt.lost || !/dialog/.test(inIt.popup?.role ?? "")) wrong.push(`the focus is on “${inIt.name}”, not in it`);
    else {
      if (!inIt.popup.inside) wrong.push("it is not inside the window");
      await page.waitForTimeout(250);
      await page.screenshot({ path: join(shots, `${run}-dialog-${name.replace(/\W+/g, "-")}.png`) });
      for (let i = 0; i < 40; i++) {
        await press(page, i < 30 ? "Tab" : "Shift+Tab");
        const now = await at(page);
        if (now.lost || !now.popup) {
          wrong.push(`Tab left it after ${i + 1}`);
          break;
        }
      }
      await press(page, "Escape");
    }
    const home = (n) => (OWN_VIEW.has(name) ? !n.lost && !n.popup : n.id === before.id);
    const back = await until(page, home, 2500);
    if (!home(back)) wrong.push(`the focus did not come back to “${before.name}” (it is on “${back.name}”)`);
    check(`Dialog “${name}”`, wrong.length === 0, wrong.join("; ") || `starts on “${inIt.name}”`);
    for (let i = 0; i < 3 && (await at(page)).popup; i++) await press(page, "Escape");
  }
}

/** A dialog from a menu, a question before something goes, and the letters in a menu. */
async function menuToDialog(page) {
  await toPageOptions(page);
  const options = await at(page);
  await press(page, "Enter");
  await until(page, (n) => n.popup?.role === "menu" && n.popup.opacity === "1");
  await press(page, "m");
  const move = await at(page);
  check("A letter goes to the entry that starts with it", /^Move/.test(move.name), move.name);
  await press(page, "Enter");
  const field = await until(page, (n) => n.popup?.role === "dialog");
  check("A dialog from a menu takes the focus in its field", field.popup?.name === "Move to" && field.name !== "Close", field.name);
  await press(page, "Escape");
  const back = await until(page, (n) => n.id === options.id, 2000);
  check("The focus is back on the menu's button", back.id === options.id, back.name);
}

/** To "Page options": F6 to the tabs, then Tab (which in the text is the text's own). */
async function toPageOptions(page) {
  await press(page, "F6");
  for (let i = 0; i < 8 && !(await page.evaluate(() => document.activeElement?.closest(".kasten-tabs") !== null)); i++) await press(page, "F6");
  for (let i = 0; i < 40; i++) {
    const now = await at(page);
    if (now.name === "Page options") return;
    await press(page, "Tab");
  }
  throw new Error("Tab never came to “Page options”");
}

const choose = async (page, letter) => {
  await press(page, "Enter");
  await until(page, (n) => n.popup?.role === "menu" && n.popup.opacity === "1");
  await press(page, letter, "Enter");
};
const notices = (page) => page.locator(".kasten-toast:not(.is-leaving)").allInnerTexts();

/** Notices, Undo from anywhere, and the list in the status bar. */
async function noticesAndUndo(page, run) {
  await toPageOptions(page);
  await choose(page, "d");
  await page.waitForSelector(".kasten-toast");
  // F6 comes to the notices, and Escape goes back.
  await toNotice(page);
  const undo = await at(page);
  check("F6 comes to the notice", undo.name === "Undo", undo.name);
  // It waits while the keyboard is on it.
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(shots, `${run}-notice.png`) });
  check("What was done is said once", (await heard(page)).filter((t) => t.startsWith("Made “")).length === 1, (await heard(page)).join(" | "));
  await press(page, "Enter");
  await until(page, (n) => !n.lost && n.name !== "Undo", 3000);
  await page.waitForFunction(() => [...document.querySelectorAll(".kasten-toast")].some((t) => /Redo/.test(t.textContent)), null, { timeout: 8000 });
  const after = await at(page);
  check("Undo in a notice runs and leaves the focus on something", !after.lost && after.shown, after.name);

  await press(page, "Control+Shift+z");
  await page.waitForFunction(() => [...document.querySelectorAll(".kasten-toast")].some((t) => /^(Done again|Restored)/.test(t.textContent)), null, { timeout: 8000 }).catch(() => {});
  check("Ctrl+Shift+Z does it again", /Done again|Restored/.test((await notices(page)).join()), (await notices(page)).join(" | "));
  await press(page, "Control+z");
  await page.waitForFunction(() => [...document.querySelectorAll(".kasten-toast")].some((t) => /Redo/.test(t.textContent)), null, { timeout: 8000 }).catch(() => {});
  check("Ctrl+Z takes it back from anywhere", /Redo/.test((await notices(page)).join()), (await notices(page)).join(" | "));

  // Something that changed since is left alone, and that stays on show.
  await page.waitForTimeout(500);
  await toPageOptions(page);
  await choose(page, "d");
  await page.waitForFunction(() => /\(copy/.test(document.title) || /\(copy/.test(document.querySelector(".kasten-topbar, header")?.textContent ?? ""), null, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const writeAndLeave = async () => {
    await intoText(page);
    await page.keyboard.type("Written after it was made. ");
    await page.waitForTimeout(2500);
    // Out of the text, which has an undo of its own, and not onto a notice, which would hold them all.
    await toStart(page);
  };
  const written = async () => (await page.locator(".ProseMirror").first().innerText()).length;
  await writeAndLeave();
  const wrote = await written();
  await press(page, "Control+z");
  await page.waitForTimeout(500);
  check("Ctrl+Z out of the text takes back what was written last", (await written()) < wrote && !/changed since/.test((await notices(page)).join()), (await notices(page)).join(" | "));
  // The step itself, by its name.
  await writeAndLeave();
  await command(page, "Undo: Made");
  await page.waitForSelector(".kasten-toast.is-failed", { timeout: 8000 }).catch(() => {});
  await page.screenshot({ path: join(shots, `${run}-not-undone.png`) });
  await page.waitForTimeout(13_000);
  const left = await page.locator(".kasten-toast.is-failed").allInnerTexts();
  check("An undo that no longer fits is refused, and says so until it is closed", /changed since/.test(left.join()), left.join(" | "));
  await toNotice(page);
  const on = await at(page);
  check("F6 comes to what went wrong", on.name === "Dismiss", on.name);
  await press(page, "Escape");
  await page.waitForFunction(() => !document.querySelector(".kasten-toast.is-failed:not(.is-leaving)"), null, { timeout: 2000 }).catch(() => {});
  const closed = await until(page, (n) => !n.lost && n.name !== "Dismiss", 2000);
  check("Escape closes the notice and goes back", !closed.lost && (await page.locator(".kasten-toast.is-failed:not(.is-leaving)").count()) === 0, `${closed.name}; ${(await notices(page)).join(" | ")}`);

  const before = await at(page);
  await command(page, "Show the last notices");
  const list = await until(page, (n) => n.popup?.name === "Notices");
  await page.waitForTimeout(200);
  await page.screenshot({ path: join(shots, `${run}-notices.png`) });
  check("The last notices can be read again", list.popup?.name === "Notices" && list.popup.inside, JSON.stringify(list.popup));
  await press(page, "Escape");
  const back = await until(page, (n) => !n.popup && !n.lost, 2000);
  check("Their list closes with Escape, back to where the keyboard was", back.id === before.id, `${before.name} -> ${back.name}`);
}

async function toNotice(page) {
  for (let i = 0; i < 12; i++) {
    await press(page, "F6");
    if (await page.evaluate(() => document.activeElement?.closest(".kasten-toasts") !== null)) return;
  }
}

/** Into the text of the page in front: "Go to the page", then Tab to the editor. */
async function intoText(page) {
  await toStart(page);
  await press(page, "Enter");
  for (let i = 0; i < 40; i++) {
    if (await page.evaluate(() => document.activeElement?.closest(".ProseMirror") !== null)) return;
    await press(page, "Tab");
  }
  throw new Error("Tab never came into the text");
}

/** F6 round the window, and what the editor's own menus say. */
async function parts(page, run) {
  await toStart(page);
  await press(page, "Shift+Tab", "Tab");
  const round = [];
  for (let i = 0; i < 9; i++) {
    await press(page, "F6");
    const now = await at(page);
    if (round.some((r) => r.id === now.id)) break;
    round.push(now);
  }
  check("F6 goes round the sidebar, the tabs and the page", round.length >= 3 && round.every((r) => !r.lost), round.map((r) => r.name.slice(0, 20)).join(" > "));
  await intoText(page);
  await press(page, "Control+End", "Enter");
  await page.keyboard.type("/");
  await page.waitForSelector(".kasten-menu");
  await press(page, "ArrowDown", "ArrowDown");
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(shots, `${run}-slash.png`) });
  const said = (await heard(page)).filter((t) => / of \d+/.test(t));
  check("The “/” menu says the chosen entry and its place", /, 3 of \d+$/.test(said.at(-1) ?? ""), said.join(" | "));
  await press(page, "Escape");
  const still = await page.evaluate(() => document.activeElement?.closest(".ProseMirror") !== null);
  check("Escape closes it and stays in the text", still && (await page.locator(".kasten-menu").count()) === 0);
}

const PARTS = {
  parts,
  dialogs: async (page, run) => {
    await menuToDialog(page);
    await dialogs(page, run);
  },
  notices: noticesAndUndo,
  menus,
};
for (const [run, how] of Object.entries(RUNS)) {
  if (value("--only") && value("--only") !== run) continue;
  for (const [name, part] of Object.entries(PARTS)) {
    if (value("--part") && value("--part") !== name) continue;
    console.log(`\n${run}, ${name}`);
    const { context, page } = await openWindow(how);
    try {
      await part(page, run);
    } catch (error) {
      await page.screenshot({ path: join(shots, `${run}-${name}-stopped.png`) }).catch(() => undefined);
      check(`${name} in ${run} runs to the end`, false, String(error).split("\n")[0]);
    }
    await context.close();
  }
}
await browser.close();
console.log(`\nPictures: ${shots}`);
console.log(failed().length ? `${failed().length} failed` : "All of it holds.");
process.exit(failed().length ? 1 : 0);
