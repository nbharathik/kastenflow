// Opens the app on Windows with a vault full of pictures and looks at it: what each picture measures once it is loaded, and how the
// window answers a real mouse. Only for the branch of 1.2.7, before its release. look.mjs <the app> <its name> [own|system: who draws the window's top]
// With the name "update" and the published app after it: first that one with its settings, tabs and notes, then the new one over it, as a person updates.
// With an installer after that, the new one comes by the installer, started as the app's own updater starts it.
// With the name "real": the published app finds the next version, and is told to install it, as a person does it in the app.
// With the name "first": the app as somebody meets it who never had it.
//
// It writes what it finds to the log, and the pictures of the screen too, as text: PIC <name> <part>/<parts> <base64>.

import { execFileSync, spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";

const { chromium } = createRequire(join(resolve(process.env.LOOK_TOOLS ?? "."), "x.js"))("playwright-core");
const [app, name, top = "own", published = "", setup = ""] = process.argv.slice(2);
/** Which app is started, and whether it is told its vault or finds it in its own settings. */
const program = { file: app, told: true };
const here = import.meta.dirname;
const work = join(process.env.RUNNER_TEMP ?? homedir(), `look-${name}`);
const vault = join(homedir(), "My Notes");
const PORT = 9333;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
let bad = 0;
const say = (ok, what, more = "") => {
  if (ok === false) bad++;
  console.log(`${ok === false ? "BAD " : ok === true ? "good" : "note"} ${what}${more === "" ? "" : `: ${typeof more === "string" ? more : JSON.stringify(more)}`}`);
};

/** The desktop, by desk.ps1. */
function desktop() {
  const child = spawn("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(here, "desk.ps1")], { stdio: ["pipe", "pipe", "inherit"] });
  const waiting = [];
  createInterface({ input: child.stdout }).on("line", (line) => waiting.shift()?.(line));
  const ask = (line) => new Promise((done) => {
    waiting.push(done);
    child.stdin.write(`${line}\n`);
  });
  return {
    ask,
    json: async (line) => {
      const answer = await ask(line);
      try {
        return JSON.parse(answer);
      } catch {
        throw new Error(`${line}: ${answer}`);
      }
    },
    end: () => child.stdin.end(),
  };
}
const desk = desktop();

const shots = [];
async function shot(what) {
  const file = join(work, `${what}.jpg`);
  const answer = await desk.ask(`shot|${file}`);
  if (answer === "ok" && existsSync(file)) shots.push([`${name}-${what}`, file]);
  else say(null, `no picture of ${what}`, answer);
}
function printShots() {
  const SIZE = 6000;
  for (const [what, file] of shots) {
    const text = readFileSync(file).toString("base64");
    const parts = Math.ceil(text.length / SIZE);
    for (let i = 0; i < parts; i++) console.log(`PIC ${what} ${i + 1}/${parts} ${text.slice(i * SIZE, (i + 1) * SIZE)}`);
  }
}

// ---------------------------------------------------------------- the app
let run = null;
let browser = null;
function start() {
  run = spawn(program.file, [], {
    stdio: "ignore",
    // With a vault of its own the app would be open more than once; here it is once, as on a person's computer.
    env: { ...process.env, ...(program.told && { KASTEN_VAULT: vault, KASTEN_SINGLE_INSTANCE: "1" }), WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT} --remote-allow-origins=*` },
  });
  run.gone = new Promise((done) => run.on("exit", (code) => done(code ?? "stopped")));
  return run;
}
const pidOf = () => Number(execFileSync("tasklist", ["/FI", "IMAGENAME eq kasten-app.exe", "/FO", "CSV", "/NH"], { encoding: "utf8" }).match(/"kasten-app\.exe","(\d+)"/)?.[1] ?? 0);
/** The app that runs now, whoever started it: another one than `not`. */
async function adopt(seconds, not = 0) {
  for (let i = 0; i < seconds; i++) {
    const pid = pidOf();
    if (pid && pid !== not) {
      const gone = (async () => {
        while (pidOf() === pid) await wait(700);
        return "ended";
      })();
      run = { pid, gone, kill: () => spawnSync("taskkill", ["/PID", String(pid), "/F"]) };
      return true;
    }
    await wait(1000);
  }
  return false;
}
const ps = (command) => execFileSync("powershell", ["-NoProfile", "-Command", command], { encoding: "utf8" }).trim();
/** What Windows says is installed. */
function installed(version) {
  const there = ps(`(Get-Item '${published || app}').VersionInfo.ProductVersion`);
  say(there.startsWith(version), `the app in its place is ${version}`, `${published || app} ${there}`);
  const listed = ps("Get-ItemProperty HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*, HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\* -ErrorAction SilentlyContinue | Where-Object DisplayName -like 'KastenFlow*' | ForEach-Object { $_.DisplayName + ' ' + $_.DisplayVersion + ' in ' + $_.InstallLocation }").split(/\r?\n/).filter(Boolean);
  say(listed.length === 1 && listed[0].includes(version), "Windows lists one KastenFlow, this one", listed);
  say(null, "its links", ps("Get-ChildItem -Path ($env:APPDATA + '\\Microsoft\\Windows\\Start Menu\\Programs'), ($env:USERPROFILE + '\\Desktop') -Recurse -Filter 'KastenFlow*.lnk' -ErrorAction SilentlyContinue | ForEach-Object FullName").split(/\r?\n/));
}
/** The real installer over what is there, with the words the app's own updater gives it; it opens the app again by itself. */
async function install() {
  const from = Date.now();
  const done = spawnSync(setup, ["/P", "/UPDATE", "/R", "/ARGS"], { timeout: 5 * 60_000 });
  say(done.status === 0, "the installer ran through", `${done.status} ${done.error ?? ""} after ${Math.round((Date.now() - from) / 1000)} s`);
  const again = await adopt(40);
  say(again, "it opened the app again by itself");
  if (!again) start();
}
/** As a person does it in the app: Settings, About, Check now, What's new, Install and restart. */
async function updateInApp(page) {
  const old = run.pid;
  await page.getByRole("button", { name: /^Settings/ }).last().click({ timeout: 8000 });
  await wait(3000);
  await page.locator(".kasten-set-nav button").filter({ hasText: /^About/ }).first().click({ timeout: 8000 });
  await wait(1500);
  await page.getByRole("button", { name: "Check now" }).click({ timeout: 8000 });
  await wait(6000);
  await shot("check-now");
  await page.getByRole("button", { name: /What.s new/ }).first().click({ timeout: 8000 });
  await wait(2500);
  await shot("whats-new");
  say(null, "it offers", await page.evaluate(() => document.querySelector(".kasten-whatsnew")?.textContent.replace(/\s+/g, " ").slice(0, 1200) ?? null));
  const files = filesNow();
  const from = Date.now();
  await page.getByRole("button", { name: "Install and restart" }).click({ timeout: 8000 });
  for (let i = 0; i < 60 && pidOf() === old; i++) {
    const words = await page.evaluate(() => document.querySelector(".kasten-whatsnew-foot")?.textContent.replace(/\s+/g, " ") ?? null).catch(() => "the page is gone");
    if (i % 5 === 0) say(null, `after ${Math.round((Date.now() - from) / 1000)} s`, words);
    await wait(2000);
  }
  await browser.close().catch(() => {});
  const again = await adopt(180, old);
  say(again, "the new version opened by itself", `after ${Math.round((Date.now() - from) / 1000)} s`);
  if (!again) start();
  return files;
}
async function connect() {
  for (let i = 0; i < 90; i++) {
    try {
      browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`, { timeout: 5000 });
      const page = await pageOf((url) => /tauri\.localhost/.test(url) && !/presenter|capture/.test(url), 20);
      if (page) return page;
      await browser.close();
    } catch (err) {
      if (i % 20 === 8) {
        say(null, "not reached yet", String(err?.message ?? err).replace(/\s+/g, " ").slice(0, 300));
        for (const what of ["json/version", "json/list"]) say(null, what, await fetch(`http://127.0.0.1:${PORT}/${what}`).then((r) => r.text(), (e) => String(e?.cause?.code ?? e)).then((text) => text.replace(/\s+/g, " ").slice(0, 900)));
        say(null, "web views", (await desk.ask("views")).slice(0, 1500));
      }
    }
    await wait(1000);
  }
  throw new Error("The app's page could not be reached");
}
async function pageOf(wanted, tries = 20) {
  for (let i = 0; i < tries; i++) {
    for (const context of browser.contexts()) for (const page of context.pages()) if (wanted(page.url())) return page;
    await wait(500);
  }
  return null;
}
const mainWindow = async () => {
  const all = (await desk.json(`windows|${run.pid}`)).filter((w) => w.title !== "" && !/presenter view|-siw$/i.test(w.title));
  return all.sort((a, b) => area(b.window) - area(a.window)).sort((a, b) => Number(b.visible) - Number(a.visible))[0] ?? null;
};
const area = ([l, t, r, b]) => Math.max(0, r - l) * Math.max(0, b - t);

/** Every picture, film and cover that can be seen on the page, and whether the web view really has it. */
const PICTURES = async () => {
  const rooms = [document];
  for (let i = 0; i < rooms.length; i++)
    for (const el of rooms[i].querySelectorAll("*")) {
      if (el.shadowRoot) rooms.push(el.shadowRoot);
      if (el.tagName === "IFRAME" && el.contentDocument) rooms.push(el.contentDocument);
    }
  const every = (selector) => rooms.flatMap((room) => [...room.querySelectorAll(selector)]);
  const seen = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1 && getComputedStyle(el).visibility !== "hidden";
  };
  const place = (el) => {
    const r = el.getBoundingClientRect();
    return [r.x, r.y, r.width, r.height].map(Math.round).join(",");
  };
  const short = (src) => {
    const plain = (() => {
      try {
        return decodeURIComponent(src);
      } catch {
        return src;
      }
    })();
    return plain.length > 90 ? `${plain.slice(0, 30)}…${plain.slice(-55)}` : plain;
  };
  const probe = (src) => new Promise((done) => {
    const one = new Image();
    one.onload = () => done([one.naturalWidth, one.naturalHeight]);
    one.onerror = () => done([0, 0]);
    setTimeout(() => done([-1, -1]), 5000);
    one.src = src;
  });
  const out = [];
  for (const img of every("img")) {
    if (!seen(img)) continue;
    if (!img.complete) {
      img.scrollIntoView({ block: "nearest" });
      await Promise.race([new Promise((done) => ["load", "error"].forEach((e) => img.addEventListener(e, done, { once: true }))), new Promise((done) => setTimeout(done, 5000))]);
    }
    out.push({ kind: "img", ok: img.complete && img.naturalWidth > 0, size: `${img.naturalWidth}x${img.naturalHeight}`, at: place(img), src: short(img.currentSrc || img.src) });
  }
  for (const image of every("image")) {
    if (!seen(image)) continue;
    const src = image.href?.baseVal ?? "";
    const [w, h] = await probe(src);
    out.push({ kind: "svg image", ok: w > 0, size: `${w}x${h}`, at: place(image), src: short(src) });
  }
  for (const film of every("video")) {
    if (!seen(film)) continue;
    for (let i = 0; i < 20 && film.readyState < 1 && !film.error; i++) await new Promise((done) => setTimeout(done, 250));
    out.push({ kind: "film", ok: film.readyState >= 1 && film.videoWidth > 0, size: `${film.videoWidth}x${film.videoHeight} ${film.duration}s`, at: place(film), src: short(film.currentSrc || film.src) });
  }
  for (const el of every("*")) {
    const src = /url\("((?:https?:\/\/asset|asset:)[^"]+)"\)/.exec(getComputedStyle(el).backgroundImage)?.[1];
    if (!src || !seen(el)) continue;
    const [w, h] = await probe(src);
    out.push({ kind: "cover", ok: w > 0, size: `${w}x${h}`, at: place(el), src: short(src) });
  }
  return out;
};
async function pictures(page, where, atLeast) {
  let found = [];
  for (let i = 0; i < 6; i++) {
    found = await page.evaluate(PICTURES).catch((err) => [{ kind: "failed", ok: false, src: String(err).slice(0, 200) }]);
    if (found.length >= atLeast && found.every((one) => one.ok)) break;
    await wait(1000);
  }
  const shown = found.filter((one) => one.ok).length;
  say(found.length >= atLeast && shown === found.length, `${where}: ${shown} of ${found.length} pictures show`, `at least ${atLeast} expected`);
  for (const one of found) console.log(`       ${one.ok ? "shows " : "EMPTY "} ${one.kind} ${one.size} at ${one.at} ${one.src}`);
}

const find = async (page, words, settle = 4000) => {
  await page.keyboard.press("Control+k");
  await wait(600);
  await page.keyboard.type(words, { delay: 15 });
  await wait(1200);
  await page.keyboard.press("Enter");
  await wait(settle);
};
const step = async (what, act) => {
  try {
    await act();
  } catch (err) {
    say(false, `${what} stopped`, String(err?.message ?? err).split("\n")[0].slice(0, 300));
    await shot(`stopped-${what.replace(/\W+/g, "-")}`);
  }
};

// ---------------------------------------------------------------- the window
const mouse = {
  move: (x, y) => desk.ask(`move|${Math.round(x)}|${Math.round(y)}`),
  click: async (x, y) => {
    await mouse.move(x, y);
    await wait(150);
    await desk.ask("down");
    await wait(60);
    await desk.ask("up");
  },
  drag: async (x, y, dx, dy) => {
    await mouse.move(x, y);
    await wait(250);
    await desk.ask("down");
    await wait(150);
    for (let i = 1; i <= 12; i++) {
      await mouse.move(x + (dx * i) / 12, y + (dy * i) / 12);
      await wait(30);
    }
    await wait(150);
    await desk.ask("up");
    await wait(700);
  },
};
/** The middle of what `selector` finds on the page, on the screen. */
async function onScreen(page, selector) {
  const at = await page.evaluate((s) => {
    const r = document.querySelector(s)?.getBoundingClientRect();
    return r && r.width > 0 ? [r.x + r.width / 2, r.y + r.height / 2, devicePixelRatio] : null;
  }, selector);
  if (!at) return null;
  const { client } = await mainWindow();
  return [client[0] + at[0] * at[2], client[1] + at[1] * at[2]];
}
/** A free place in the row at the top, to hold the window by. */
async function freePlace(page) {
  const at = await page.evaluate(() => {
    for (let x = innerWidth - 150; x > 300; x -= 10) {
      const el = document.elementFromPoint(x, 14);
      if (el?.hasAttribute("data-tauri-drag-region")) return [x, 14, devicePixelRatio, el.className];
    }
    return null;
  });
  if (!at) return null;
  const { client } = await mainWindow();
  return [client[0] + at[0] * at[2], client[1] + at[1] * at[2]];
}
const same = (a, b, off = 2) => a.every((one, i) => Math.abs(one - b[i]) <= off);

async function theWindow(page) {
  const { screen, work: room } = await desk.json("screen");
  const first = await mainWindow();
  say(null, "window", first);
  const drawn = await page.evaluate(() => ({
    frame: document.documentElement.dataset.frame ?? null,
    size: [innerWidth, innerHeight, devicePixelRatio],
    buttons: [...document.querySelectorAll(".kasten-window-button")].map((b) => `${b.getAttribute("aria-label")} ${["x", "y", "width", "height"].map((k) => Math.round(b.getBoundingClientRect()[k])).join(",")}`),
  }));
  say(drawn.frame === "own" && drawn.buttons.length === 3, "the page draws the window's top", drawn);
  const edges = first.client.map((v, i) => v - first.window[i]);
  say(Math.abs(edges[1]) <= 1, "no bar of the system's over the page", `client inside window by ${edges.join(",")}`);

  await step("maximize", async () => {
    await mouse.click(...(await onScreen(page, ".kasten-window-button.is-maximize")));
    await wait(1200);
    const large = await mainWindow();
    say(large.large, "the button maximizes", large);
    say(same(large.client, room, 1), "maximized, the page fills the screen without the taskbar, and nothing of it is cut off", `page ${large.client.join(",")} room ${room.join(",")} screen ${screen.join("x")}`);
    const inner = await page.evaluate(() => [innerWidth * devicePixelRatio, innerHeight * devicePixelRatio, document.querySelector(".kasten-window-button.is-restore") !== null]);
    say(inner[2] && same(inner.slice(0, 2), [room[2] - room[0], room[3] - room[1]]), "the page knows its new size and offers the one before", inner);
    await shot("maximized");
    await mouse.click(...(await onScreen(page, ".kasten-window-button.is-restore")));
    await wait(1200);
    const back = await mainWindow();
    say(!back.large && same(back.window, first.window), "the button gives the size before back", back.window);
  });
  await step("double click", async () => {
    const at = await freePlace(page);
    say(at !== null, "there is a free place in the row at the top");
    await mouse.click(...at);
    await wait(90);
    await mouse.click(...at);
    await wait(1200);
    say((await mainWindow()).large, "a double click on the row at the top maximizes");
    const again = await freePlace(page);
    await mouse.click(...again);
    await wait(90);
    await mouse.click(...again);
    await wait(1200);
    const back = await mainWindow();
    say(!back.large && same(back.window, first.window), "another one gives the size before back", back.window);
  });
  await step("move", async () => {
    await mouse.drag(...(await freePlace(page)), 60, 40);
    const moved = await mainWindow();
    say(same(moved.window, first.window.map((v, i) => v + (i % 2 ? 40 : 60)), 3), "the row at the top moves the window", `${first.window.join(",")} to ${moved.window.join(",")}`);
  });
  await step("edges", async () => {
    const { id, window: [left, above, right] } = await mainWindow();
    say(null, "in the window, the one on top first", await desk.ask(`kids|${id}`));
    for (const down of [0, 1, 2, 3, 5, 9]) say(null, `${down} px under the top edge`, await desk.ask(`at|${Math.round((left + right) / 2)}|${above + down}`));
    for (const [what, pick, side] of [
      ["right", ({ window: [, t, r, b] }) => [r - 3, (t + b) / 2, -70, 0], 2],
      ["bottom", ({ window: [l, , r, b] }) => [(l + r) / 2, b - 3, 0, -50], 3],
      ["left", ({ window: [l, t, , b] }) => [l + 3, (t + b) / 2, 40, 0], 0],
      ["top", ({ window: [l, t, r] }) => [(l + r) / 2, t + 2, 0, 30], 1],
    ]) {
      // From just inside the window's edge, then, where the system keeps an edge outside of it, from there.
      const before = await mainWindow();
      const [x, y, dx, dy] = pick(before);
      await mouse.drag(x, y, dx, dy);
      const after = await mainWindow();
      const by = after.window.map((v, i) => v - before.window[i]);
      say(by[side] !== 0 && by.every((v, i) => i === side || v === 0), `the ${what} edge changes the window's size`, `by ${by.join(",")}`);
    }
  });
  await step("minimize", async () => {
    await mouse.click(...(await onScreen(page, ".kasten-window-button.is-minimize")));
    await wait(1200);
    const small = await mainWindow();
    say(small.small, "the button minimizes", { small: small.small });
    await desk.ask(`show|${small.id}|9`);
    await wait(1200);
    const back = await mainWindow();
    say(!back.small && back.visible, "it comes back from the taskbar", back.window);
  });
  await shot("after-window");
}

// ---------------------------------------------------------------- what is looked at
async function prepare() {
  rmSync(work, { recursive: true, force: true });
  mkdirSync(work, { recursive: true });
  rmSync(vault, { recursive: true, force: true });
  cpSync(resolve(here, "../../fixtures/dev-vault"), vault, { recursive: true });
  cpSync(join(here, "vault"), vault, { recursive: true });
  say(null, "screen", await desk.json("screen"));
  say(null, "sizes there are", await desk.ask("modes"));
  for (const size of ["1920|1080", "1600|1200", "1600|900", "1440|900", "1280|1024"]) {
    const answer = await desk.ask(`resize|${size}`);
    if (answer === "0") break;
  }
  await wait(1500);
  say(null, "screen now", await desk.json("screen"));
}

async function look() {
  await prepare();
  const from = Date.now();
  start();
  let page = await connect();
  say(null, "the app's page", `${page.url()} after ${Date.now() - from} ms`);
  page.on("console", (line) => line.type() === "error" && console.log(`       page: ${line.text().slice(0, 300)}`));
  page.on("requestfailed", (request) => console.log(`       not loaded: ${request.url().slice(0, 200)} ${request.failure()?.errorText}`));
  page.on("response", (response) => response.status() >= 400 && console.log(`       ${response.status()} ${decodeURIComponent(response.url()).slice(0, 200)}`));
  await wait(8000);
  await page.keyboard.press("Escape");
  await wait(800);
  say(null, "window", await mainWindow());
  await shot("first");

  if (top === "own") await step("the window", () => theWindow(page));

  await step("page", async () => {
    await find(page, "aaa pictures page", 5000);
    await pictures(page, "a page", 5);
    await shot("page");
  });
  await step("gallery", async () => {
    await find(page, "aab gallery page", 5000);
    await pictures(page, "a gallery", 3);
    await shot("gallery");
  });
  await step("whiteboard", async () => {
    await find(page, "aaa-board", 6000);
    await pictures(page, "a whiteboard", 3);
    await shot("board");
  });
  await step("slides", async () => {
    await find(page, "qwertz", 8000);
    await pictures(page, "slides", 6);
    await shot("slides");
  });
  await step("presenting", async () => {
    await page.keyboard.press("F5");
    await wait(6000);
    await pictures(page, "presenting", 3);
    const full = await mainWindow();
    const { screen } = await desk.json("screen");
    say(same(full.client, [0, 0, ...screen], 1), "the talk fills the whole screen", full.client);
    await shot("present");
    const spot = await page.evaluate(() => {
      const img = [...document.querySelectorAll(".ks-show img")].find((one) => one.getBoundingClientRect().width > 40);
      const r = img?.getBoundingClientRect();
      return r ? [r.x + r.width / 2, r.y + r.height / 2, devicePixelRatio] : null;
    });
    if (!spot) throw new Error("no picture to press");
    await mouse.click(full.client[0] + spot[0] * spot[2], full.client[1] + spot[1] * spot[2]);
    await wait(1500);
    const zoomed = await page.evaluate(() => {
      const r = document.querySelector(".ks-show-lightbox img")?.getBoundingClientRect();
      return r ? [Math.round(r.width), Math.round(r.height)] : null;
    });
    say(zoomed !== null && zoomed[0] > 300, "a click makes the picture large", zoomed);
    await shot("present-large");
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press("Escape");
      await wait(1200);
    }
    const after = await mainWindow();
    say(!same(after.client, [0, 0, ...screen], 1), "after the talk the window has its size again", after.window);
    await shot("after-present");
  });
  await step("presenter's window", async () => {
    await page.keyboard.press("Alt+F5");
    const beside = await pageOf((url) => /presenter/.test(url), 30);
    if (!beside) throw new Error("no window of the presenter's");
    await wait(6000);
    await pictures(beside, "the presenter's window", 1);
    await shot("presenter");
    await beside.keyboard.press("Escape");
    await wait(2000);
    await page.keyboard.press("Escape");
    await wait(1500);
    await beside.getByRole("button", { name: "Close", exact: true }).click({ timeout: 5000 }).catch((err) => say(false, "no button to close the presenter's window", String(err?.message ?? err).slice(0, 200)));
    await wait(1500);
    const windows = await desk.json(`windows|${run.pid}`);
    say(!windows.some((w) => w.visible && /presenter view/i.test(w.title)), "its button closes the presenter's window", windows.map((w) => w.title).filter(Boolean).join("  "));
  });
  await step("PowerPoint", async () => {
    await find(page, "slides", 3500);
    const field = page.locator('input[type="file"][aria-label="PowerPoint file"]').first();
    await field.setInputFiles(resolve(here, "../../fixtures/decks/pptx/python-pptx.pptx"), { timeout: 8000 });
    await wait(9000);
    await pictures(page, "slides from a PowerPoint file", 1);
    await shot("powerpoint");
  });
  if (top !== "own") return;
  await step("a page inside", async () => {
    await page.getByText("Seaside trip", { exact: true }).first().click({ button: "right" });
    await wait(900);
    await page.getByRole("menuitem", { name: "Add a sub-page" }).click();
    await wait(4000);
    await page.keyboard.type("Packing list", { delay: 20 });
    await page.keyboard.press("Enter");
    await wait(500);
    await page.keyboard.type("Towels and a book", { delay: 20 });
    await wait(6000);
    const files = readdirSync(vault, { recursive: true }).map(String).filter((file) => /seaside|packing/i.test(file));
    const home = files.find((file) => /seaside-trip[\\/]_project\.md$/.test(file));
    say(home !== undefined && files.some((file) => /packing-list\.md$/.test(file)), "a page with a page inside it is a project, on the disk too", files.join("  "));
    if (home) say(readFileSync(join(vault, home), "utf8").includes("Seaside trip"), "with the words it had", readFileSync(join(vault, home), "utf8").slice(0, 260));
    await shot("project");
  });
  await step("names after a press", async () => {
    // The real pointer, for only with that the system shows a box of its own.
    for (const [name, selector] of [["tab", ".kasten-tab.is-active .kasten-tab-face"], ["page-options", 'button[aria-label="Page options"]']]) {
      const [x, y] = await onScreen(page, selector);
      await mouse.click(x, y);
      await wait(300);
      await mouse.move(x + 2, y);
      await wait(200);
      await mouse.move(x, y);
      await wait(2500);
      const named = await page.evaluate((s) => document.querySelector(s)?.closest("[title]")?.getAttribute("title") ?? null, selector);
      say(!named, `the pointer rests on the ${name} it pressed: the browser has nothing to show`, JSON.stringify(named));
      await shot(`pressed-${name}`);
      await page.keyboard.press("Escape");
      await wait(500);
    }
  });
  await step("terminal", async () => {
    const said = () => page.evaluate(() => [...document.querySelectorAll(".xterm-rows")].map((rows) => rows.textContent.replace(/\s+/g, " ").trim().slice(-900)));
    await find(page, "new terminal", 5000);
    await shot("terminal");
    await page.getByText("Shell", { exact: true }).first().click();
    await wait(8000);
    await page.keyboard.type("echo one-$env:OS-%OS%", { delay: 30 });
    await page.keyboard.press("Enter");
    await wait(3000);
    const first = await said();
    say(/one-\S*Windows_NT/.test(first.join(" ")), "a shell starts, takes what is typed and answers", first);
    say(/PS C:\\Users\\[^\\]+\\My Notes>/.test(first.join(" ")), "its line begins with the folder's usual name");
    await page.keyboard.type("cmd /c cd", { delay: 30 });
    await page.keyboard.press("Enter");
    await wait(2500);
    const cmd = (await said()).join(" ");
    say(/cmd \/c cd\s*C:\\Users\\[^\\]+\\My Notes/.test(cmd) && !/UNC/.test(cmd), "cmd works in it", cmd.slice(-200));
    await shot("terminal-shell");
    // The button at the end of the open tab, as a person presses it.
    const tab = page.locator(".kasten-tab.is-active").last();
    await tab.hover();
    await tab.locator(".kasten-tab-close").click({ timeout: 5000 });
    await wait(1500);
    say(null, "asked on closing its tab", await page.evaluate(() => [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')].map((d) => d.textContent.slice(0, 160))));
    await find(page, "new terminal", 4000);
    await shot("terminal-running");
    const running = await page.evaluate(() => document.querySelector(".kasten-term-start")?.textContent.slice(0, 200) ?? null);
    say(/Running/.test(running ?? ""), "its tab closed, the main page lists it", running);
    await page.locator('.kasten-term-group[aria-label="Running"] [role="row"]').first().click();
    await wait(3000);
    const again = await said();
    say(/one-\S*Windows_NT/.test(again.join(" ")), "opened from there, all it said is still there", again);
    await page.keyboard.type("echo two", { delay: 30 });
    await page.keyboard.press("Enter");
    await wait(2000);
    await page.getByRole("button", { name: "Split view" }).first().click();
    await wait(700);
    await page.getByRole("menuitem", { name: "Another terminal beside it" }).click();
    await wait(4000);
    await shot("terminal-split");
    say(null, "split", await said());
    await page.getByRole("button", { name: "End Shell" }).first().click({ timeout: 5000 });
    await wait(2500);
    say(null, "ended", await page.evaluate(() => [...document.querySelectorAll(".kasten-term-start")].map((d) => d.textContent.slice(0, 160))));
  });
  await step("second start", async () => {
    const before = await mainWindow();
    await mouse.click(...(await onScreen(page, ".kasten-window-button.is-maximize")));
    await wait(1500);
    await page.evaluate(() => void window.__TAURI_INTERNALS__.invoke("quit_app")).catch(() => {});
    const gone = await Promise.race([run.gone, wait(15000).then(() => null)]);
    say(gone !== null, "Quit ends the app", String(gone));
    if (gone === null) run.kill();
    await browser.close().catch(() => {});
    await wait(3000);
    start();
    page = await connect();
    await wait(8000);
    const { work: room } = await desk.json("screen");
    const large = await mainWindow();
    say(large.large && same(large.client, room, 1), "left maximized, it opens maximized, and whole", large);
    await shot("second-start");
    await mouse.click(...(await onScreen(page, ".kasten-window-button.is-restore")));
    await wait(1500);
    const back = await mainWindow();
    say(!back.large && same(back.window, before.window, 3), "and has its size from before", `${before.window.join(",")} now ${back.window.join(",")}`);
  });
  await step("closing", async () => {
    await mouse.click(...(await onScreen(page, ".kasten-window-button.is-close")));
    const gone = await Promise.race([run.gone, wait(7000).then(() => null)]);
    const left = gone === null ? await mainWindow() : null;
    say(gone !== null || !left?.visible, "the button closes the window", gone !== null ? `the app ended with ${gone}` : "it waits in the tray");
    await shot("closed");
    if (gone !== null) return;
    const again = spawn(app, [], { stdio: "ignore", env: { ...process.env, KASTEN_VAULT: vault, KASTEN_SINGLE_INSTANCE: "1" } });
    await wait(6000);
    const back = await mainWindow();
    say(back?.visible && !back.small, "starting it again brings the window back", back);
    await shot("again");
    again.kill();
  });
}

/** Every file of the vault with a mark of what is in it, without what the app keeps for itself. */
const filesNow = () =>
  new Map(
    readdirSync(vault, { recursive: true })
      .map(String)
      .filter((file) => !/^\.(kasten|git|trash)\b/.test(file) && statSync(join(vault, file)).isFile())
      .map((file) => [file, createHash("sha1").update(readFileSync(join(vault, file))).digest("hex")]),
  );
function changedFiles(before, after) {
  return [...[...before].filter(([file, mark]) => after.get(file) !== mark).map(([file]) => `${after.has(file) ? "changed" : "gone"} ${file}`), ...[...after.keys()].filter((file) => !before.has(file)).map((file) => `new ${file}`)];
}
const tabsNow = (page) => page.evaluate(() => [...document.querySelectorAll(".kasten-tab")].map((tab) => `${tab.classList.contains("is-active") ? "*" : ""}${tab.textContent.trim()}`));
const listen = (page) => {
  page.on("console", (line) => line.type() === "error" && console.log(`       page: ${line.text().slice(0, 300)}`));
  page.on("pageerror", (err) => say(false, "an error on the page", String(err).slice(0, 300)));
};

async function update() {
  await prepare();
  // As after "Open a folder" in the app.
  const config = join(process.env.APPDATA, "io.github.nbharathik.kasten");
  mkdirSync(config, { recursive: true });
  writeFileSync(join(config, "settings.json"), JSON.stringify({ vault, recent: [vault] }));
  Object.assign(program, { file: published, told: false });
  start();
  let page = await connect();
  listen(page);
  await wait(8000);
  await page.keyboard.press("Escape");
  await wait(800);
  await page
    .evaluate(() => {
      localStorage.setItem("kasten.theme", "dark");
      location.reload();
    })
    .catch(() => {});
  await wait(7000);
  await find(page, "aaa pictures page", 4000);
  for (const words of ["qwertz", "aaa-board", "old trip with pages"]) {
    await page.keyboard.press("Control+t");
    await wait(1200);
    await find(page, words, 5000);
  }
  const [, , right, bottom] = (await mainWindow()).window;
  await mouse.drag(right - 4, bottom - 4, -120, -90);
  await wait(1500);
  const then = { window: await mainWindow(), tabs: await tabsNow(page), kept: await page.evaluate(() => Object.keys(localStorage).map((key) => `${key} ${localStorage.getItem(key).length}`)) };
  say(null, "1.2.6 says", await page.evaluate(() => window.__TAURI_INTERNALS__.invoke("plugin:app|version").catch((err) => String(err))));
  say(null, "its window", then.window);
  say(null, "its tabs", then.tabs);
  say(null, "what its window keeps", then.kept);
  await shot("published");
  let files;
  Object.assign(program, { file: app });
  let from = Date.now();
  if (name === "real") files = await updateInApp(page);
  else {
    await page.evaluate(() => void window.__TAURI_INTERNALS__.invoke("quit_app")).catch(() => {});
    const gone = await Promise.race([run.gone, wait(20000).then(() => null)]);
    say(gone !== null, "1.2.6 quits", String(gone));
    if (gone === null) run.kill();
    await browser.close().catch(() => {});
    await wait(4000);
    files = filesNow();
    from = Date.now();
    if (setup) await install();
    else start();
  }
  say(null, "files of the vault", files.size);
  say(null, "the app's settings", readFileSync(join(config, "settings.json"), "utf8").replace(/\s+/g, " ").slice(0, 600));
  if (setup || name === "real") installed(process.env.LOOK_TO ?? "1.2.7");
  page = await connect();
  listen(page);
  say(null, "1.2.7's page", `after ${Date.now() - from} ms`);
  await wait(9000);
  await shot("first");
  say(null, "it says", await page.evaluate(() => window.__TAURI_INTERNALS__.invoke("plugin:app|version").catch((err) => String(err))));
  const tabs = await tabsNow(page);
  say(JSON.stringify(tabs) === JSON.stringify(then.tabs), "the same tabs are open, the same one in front", tabs);
  const now = await mainWindow();
  const edges = now.client.map((v, i) => v - now.window[i]);
  say(Math.abs(edges[1]) <= 1, "no bar of the system's over the page", `client inside window by ${edges.join(",")}`);
  const wide = ([l, t, r, b]) => [r - l, b - t];
  say(same(now.window.slice(0, 2), then.window.window.slice(0, 2), 9) && same(wide(now.client), wide(then.window.client), 2), "the window has its place and its size", `${then.window.window.join(",")} (page ${wide(then.window.client).join("x")}) now ${now.window.join(",")} (page ${wide(now.client).join("x")})`);
  const look = await page.evaluate(() => ({ theme: document.documentElement.dataset.theme ?? document.documentElement.className, back: getComputedStyle(document.body).backgroundColor, frame: document.documentElement.dataset.frame ?? null, asks: [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')].map((d) => d.textContent.slice(0, 200)) }));
  say(/dark/.test(JSON.stringify(look.theme)) && look.asks.length === 0, "it is still dark, and asks nothing", look);
  await sidebar(page, "My Notes");
  for (const [i, where, atLeast] of [[0, "the page's tab", 5], [1, "the slides' tab", 6], [2, "the whiteboard's tab", 3], [3, "the old page's tab", 1]])
    await step(where, async () => {
      await page.locator(".kasten-tab").nth(i).locator(".kasten-tab-face").click({ timeout: 5000 });
      await wait(4500);
      await pictures(page, where, atLeast);
      await shot(`tab-${i + 1}`);
    });
  await step("the old page", async () => {
    say(null, "its parts", await page.evaluate(() => [...document.querySelectorAll('.kasten-pane [role="tablist"]')].map((list) => [...list.querySelectorAll('[role="tab"]')].map((tab) => tab.textContent.trim()).join(" | "))));
    say(null, "the sidebar", await page.evaluate(() => [...document.querySelectorAll(".side-title")].map((one) => one.textContent.trim())));
    await find(page, "old hotel", 4000);
    await shot("old-sub-page");
    say(null, "the path at the top", await page.evaluate(() => document.querySelector('nav[aria-label*="readcrumb"], .kasten-crumbs')?.textContent ?? null));
  });
  await wait(3000);
  const changed = changedFiles(files, filesNow());
  say(changed.length === 0, "opening and looking changed no file", changed.slice(0, 20));
  await step("writing", async () => {
    await page.getByText("Close to the harbour.", { exact: true }).last().click({ timeout: 5000 });
    await page.keyboard.press("End");
    await page.keyboard.type(" With a view.", { delay: 20 });
    await wait(5000);
    const wrote = changedFiles(files, filesNow());
    say(wrote.length === 1 && /old-hotel/.test(wrote[0]) && /Close to the harbour\. With a view\./.test(readFileSync(join(vault, wrote[0].replace(/^\w+ /, "")), "utf8")), "what is written goes into its own file, where it was", wrote);
  });
  await page.evaluate(() => void window.__TAURI_INTERNALS__.invoke("quit_app")).catch(() => {});
  say((await Promise.race([run.gone, wait(20000).then(() => null)])) !== null, "1.2.7 quits");
}

/** The views, their numbers and the pages end at one line, and the foot names the folder. */
async function sidebar(page, folder) {
  const found = await page.evaluate(() => {
    const right = (selector) => [...new Set([...document.querySelectorAll(selector)].map((el) => Math.round(el.getBoundingClientRect().right)))];
    return { bar: getComputedStyle(document.documentElement).getPropertyValue("--bar"), views: right(".side-view"), pages: right(".side-row"), foot: document.querySelector(".side-vault-title")?.textContent ?? null };
  });
  say(found.views.length === 1 && found.pages.length === 1 && found.views[0] === found.pages[0], "the views and the pages end at one line", found);
  say(found.foot === folder, "the foot names the folder", found.foot);
}

/** The app as somebody meets it who never had it: no settings, no notes. */
async function firstStart() {
  await prepare();
  rmSync(vault, { recursive: true, force: true });
  Object.assign(program, { told: false });
  start();
  let page = await connect();
  listen(page);
  await wait(7000);
  await shot("welcome");
  const seen = await page.evaluate(() => ({
    title: document.querySelector("h1")?.textContent ?? null,
    ways: [...document.querySelectorAll(".kasten-way-title")].map((one) => one.textContent),
    buttons: document.querySelectorAll(".kasten-window-button").length,
    under: [...document.querySelectorAll("main *")].some((el) => el.children.length === 0 && el.textContent.trim() !== "" && el.getBoundingClientRect().top < 36 && el.getBoundingClientRect().right > innerWidth - 138),
  }));
  say(/Welcome/.test(seen.title ?? "") && seen.ways.length === 3 && seen.buttons === 3 && !seen.under, "the first screen, with the window's buttons", seen);
  await step("holding the first screen", async () => {
    const before = await mainWindow();
    const at = await page.evaluate(() => (document.elementFromPoint(500, 14)?.hasAttribute("data-tauri-drag-region") ? [500, 14, devicePixelRatio] : null));
    say(at !== null, "there is a place to hold it by");
    await mouse.drag(before.client[0] + at[0] * at[2], before.client[1] + at[1] * at[2], 50, 30);
    const moved = await mainWindow();
    say(same(moved.window, before.window.map((v, i) => v + (i % 2 ? 30 : 50)), 3), "it moves", `${before.window.join(",")} to ${moved.window.join(",")}`);
  });
  await step("making the folder", async () => {
    await page.getByText("Make a new folder for my notes", { exact: true }).click({ timeout: 5000 });
    await wait(1200);
    await shot("make");
    const where = await page.evaluate(() => document.querySelector("form code")?.textContent ?? null);
    say(where !== null && !existsSync(where), "it says where the folder will be", where);
    await page.getByRole("button", { name: "Make the folder" }).click({ timeout: 5000 });
    // It starts anew with the folder.
    await wait(4000);
    await browser.close().catch(() => {});
    page = await connect();
    listen(page);
    await wait(8000);
    await shot("made");
    say(existsSync(where), "the folder is there", existsSync(where) ? readdirSync(where).join(" ") : "");
    await sidebar(page, where.split("\\").pop());
    say(null, "asked", await page.evaluate(() => [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')].map((d) => d.textContent.slice(0, 200))));
    await page.keyboard.press("Escape");
    await wait(600);
    await page.keyboard.press("Control+Shift+n");
    await wait(2500);
    await page.keyboard.type("My first page", { delay: 25 });
    await page.keyboard.press("Enter");
    await wait(400);
    await page.keyboard.type("Hello from the first day", { delay: 25 });
    await wait(5000);
    await shot("first-page");
    const file = readdirSync(where, { recursive: true }).map(String).find((one) => /my-first-page\.md$/.test(one));
    say(file !== undefined && /Hello from the first day/.test(readFileSync(join(where, file), "utf8")), "a first page is saved", file ?? "no file");
    await page.evaluate(() => void window.__TAURI_INTERNALS__.invoke("quit_app")).catch(() => {});
    await browser.close().catch(() => {});
    await wait(8000);
    start();
    page = await connect();
    await wait(8000);
    say((await Promise.race([run.gone, wait(200).then(() => null)])) === null, "it had quit: this one runs by itself");
    await shot("again");
    say(/My first page/.test((await tabsNow(page)).join(" ")), "started again, the page is open", await tabsNow(page));
  });
}

const stop = setTimeout(() => {
  say(false, "it took too long");
  printShots();
  process.exit(1);
}, 15 * 60_000);
try {
  await { update, real: update, first: firstStart }[name]?.();
  if (!["update", "real", "first"].includes(name)) await look();
} catch (err) {
  say(false, "the look stopped", String(err?.stack ?? err).slice(0, 600));
  await shot("stopped");
}
clearTimeout(stop);
run?.kill();
desk.end();
console.log(`${bad} bad`);
printShots();
process.exit(bad ? 1 : 0);
