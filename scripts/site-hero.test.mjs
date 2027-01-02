import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { includePartials } from "./build-site.mjs";

const require = createRequire(new URL("../app/package.json", import.meta.url));
const { JSDOM } = require("jsdom");

// The demos read the document and `matchMedia` as globals, the way a page gives them.
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
const { setupHero } = await import("../site/js/hero.js");

const read = (file) => readFileSync(new URL(`../site/${file}`, import.meta.url), "utf8");
const assemble = (file) => includePartials(read(file), read).replaceAll("__REPO__", "owner/kasten").replaceAll("__SITE__", "https://kasten.example");
const heroHtml = assemble("partials/hero.html");

function fixture(t) {
  const { window } = new JSDOM(`<!doctype html><body>${heroHtml}</body>`, { url: "https://kasten.example/", pretendToBeVisual: true });
  const saved = { window: globalThis.window, document: globalThis.document, Event: globalThis.Event };
  globalThis.window = window;
  globalThis.document = window.document;
  globalThis.Event = window.Event;
  t.after(() => {
    Object.assign(globalThis, saved);
    window.close();
  });
  const loaded = [];
  const root = window.document.querySelector("[data-hero]");
  const hero = setupHero(root, { load: async (name) => (loaded.push(name), { default() {} }) });
  const $ = (selector) => root.querySelector(selector);
  const $$ = (selector) => [...root.querySelectorAll(selector)];
  const lines = () => [...$("[data-code]").children].map((line) => line.textContent.trimEnd());
  const tabs = $$('.tabs [role="tab"]');
  return { window, hero, loaded, tabs, $, $$, lines };
}

/** Lets mocked timers run, and the promises waiting on them. */
async function advance(t, ms) {
  for (let spent = 0; spent < ms; spent += 50) {
    t.mock.timers.tick(50);
    await new Promise((done) => setImmediate(done));
  }
}

const key = (window, el, name) => el.dispatchEvent(new window.KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true }));

test("ticking, the status, the title and a page link change the Markdown file beside the page", (t) => {
  const { window, $, lines } = fixture(t);
  $('[data-try="tick"]').click();
  assert.ok(lines().includes("- [x] Offline maps"));
  $('[data-try="tick"]').click();
  assert.ok(lines().includes("- [x] Travel insurance"));
  $('[data-try="tick"]').click();
  assert.ok(lines().includes("- [ ] Travel insurance"), "with every to-do ticked the example unticks the last");

  $('[data-try="status"]').click();
  assert.ok(lines().includes("  status: Booked"));
  assert.equal($("[data-status]").value, "Booked");

  const title = $("[data-title]");
  title.value = "Weekend away";
  title.dispatchEvent(new window.Event("input", { bubbles: true }));
  assert.equal($("[data-path]").textContent, "library/weekend-away.md");
  assert.ok(lines().includes("title: Weekend away"));

  $('[data-try="link"]').click();
  assert.equal($("[data-input]").value, "Pack light, and see [[");
  assert.equal($("[data-suggest]").hidden, false);
  key(window, $("[data-input]"), "Enter");
  assert.equal($("[data-input]").value, "Pack light, and see [[Packing list]] ");
  key(window, $("[data-input]"), "Enter");
  assert.ok(lines().includes("Pack light, and see [[Packing list]]"));
  assert.equal($("[data-lines] .df-link").textContent, "Packing list");
});

test("the sample Claude writes a marked itinerary into the page and file, and Undo takes out only that", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { hero, $, $$, lines } = fixture(t);
  hero.demo.type("Pack light");
  hero.demo.commit();

  const claude = $('[data-try="claude"]');
  claude.click();
  assert.ok(claude.disabled, "no second request while Claude writes");
  await advance(t, 3000);
  assert.equal($$(".df-lines .is-agent").length, 4);
  const file = lines();
  const at = file.indexOf("## Itinerary");
  assert.ok(at > 0);
  assert.equal(file[at + 1], "");
  assert.deepEqual(file.slice(at + 2, at + 5).map((line) => line.slice(0, 11)), ["- Wednesday", "- Thursday:", "- Friday: ["], "a list stays together");
  assert.ok(file.includes("- Thursday: the [[Harbour walk]], then the market"));
  assert.match(claude.textContent, /Undo Claude/);
  assert.ok(!claude.disabled);

  claude.click();
  assert.equal($$(".df-lines .is-agent").length, 0);
  assert.ok(!lines().includes("## Itinerary"));
  assert.ok(lines().includes("Pack light"), "what the visitor wrote stays");
  assert.match(claude.textContent, /Ask Claude/);
});

test("starting over mid-write stops Claude and restores the page", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { hero, $, $$, lines } = fixture(t);
  $('[data-try="tick"]').click();
  hero.demo.type("A note");
  hero.demo.commit();
  $('[data-try="claude"]').click();
  await advance(t, 800);
  $('[data-try="reset"]').click();
  await advance(t, 4000);
  assert.equal($$(".df-lines p").length, 0);
  assert.ok(lines().includes("- [ ] Offline maps"));
  assert.equal($("[data-status]").value, "Planning");
  assert.ok(!$('[data-try="claude"]').disabled);
  assert.match($('[data-try="claude"]').textContent, /Ask Claude/);
});

test("the tabs show one view at a time, move with the keyboard and start live views once", (t) => {
  const { window, tabs, $$, loaded } = fixture(t);
  const open = () => tabs.filter((tab) => tab.getAttribute("aria-selected") === "true");
  assert.equal(tabs.length, 7);
  assert.deepEqual(open(), [tabs[0]]);
  assert.deepEqual(loaded, [], "views that are not open have not started");

  tabs[3].click();
  assert.deepEqual(open(), [tabs[3]]);
  assert.deepEqual($$(".panel.is-active").map((panel) => panel.id), ["view-board"]);
  assert.equal($$(".panel[inert]").length, 6, "views that are not shown cannot be reached");
  assert.deepEqual(loaded, ["board"]);

  key(window, tabs[3], "ArrowRight");
  assert.deepEqual(open(), [tabs[4]]);
  key(window, tabs[4], "End");
  assert.deepEqual(open(), [tabs[6]]);
  assert.equal(window.document.activeElement, tabs[6]);
  key(window, tabs[6], "Home");
  assert.deepEqual(open(), [tabs[0]]);
  tabs[3].click();
  assert.deepEqual(loaded, ["board", "ai"], "reopening a view does not start it again");
});

test("scrolling is the page's own: it picks no view, and no view holds the page", (t) => {
  const { window, tabs } = fixture(t);
  tabs[2].click();
  for (const type of ["scroll", "wheel", "touchmove"]) {
    const event = new window.Event(type, { bubbles: true, cancelable: true });
    tabs[2].dispatchEvent(event);
    window.dispatchEvent(new window.Event(type, { cancelable: true }));
    assert.ok(!event.defaultPrevented, type);
  }
  assert.equal(tabs.findIndex((tab) => tab.getAttribute("aria-selected") === "true"), 2);
  assert.doesNotMatch(read("css/hero.css"), /position:\s*(sticky|fixed)|scroll-snap|infinite/);
});

// The whole page, as it is built.

const { document: page } = new JSDOM(assemble("index.html")).window;

test("every id is unique and every link, tab and label on the page points at something", () => {
  const ids = [...page.querySelectorAll("[id]")].map((el) => el.id);
  assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), []);
  for (const a of page.querySelectorAll('a[href^="#"]')) {
    if (a.getAttribute("href") !== "#") assert.ok(page.getElementById(a.getAttribute("href").slice(1)), a.outerHTML);
  }
  for (const el of page.querySelectorAll("[aria-controls], [aria-labelledby]")) {
    for (const id of `${el.getAttribute("aria-controls") ?? ""} ${el.getAttribute("aria-labelledby") ?? ""}`.split(/\s+/).filter(Boolean)) {
      assert.ok(page.getElementById(id), `${id} is named by ${el.outerHTML.slice(0, 80)}`);
    }
  }
  assert.equal(page.querySelectorAll("h1").length, 1);
});

test("each view's tab has a panel that names it back, a line about it, and something to see", () => {
  const tabs = [...page.querySelectorAll(".tabs [role=tab]")];
  const panels = [...page.querySelectorAll(".panels > .panel")];
  assert.equal(tabs.length, 7);
  assert.equal(panels.length, tabs.length);
  for (const tab of tabs) {
    const panel = page.getElementById(tab.getAttribute("aria-controls"));
    assert.equal(panel.getAttribute("role"), "tabpanel");
    assert.equal(panel.getAttribute("aria-labelledby"), tab.id);
    assert.ok(panel.querySelector(".view-note").textContent.trim(), tab.id);
    assert.ok(panel.querySelector(".window [data-demo], .window .view-shot"), tab.id);
  }
  assert.equal(page.querySelectorAll(".panel.is-active").length, 1);
});

test("the styles ask nothing of other hosts: no web fonts, no imports", () => {
  const sheets = [...page.querySelectorAll('link[rel="stylesheet"]')].map((link) => link.getAttribute("href"));
  assert.ok(sheets.length >= 10);
  for (const href of sheets) {
    assert.ok(!/^[a-z]+:|^\/\//i.test(href), `${href} is the site's own`);
    assert.doesNotMatch(read(href), /@font-face|@import|url\(\s*["']?(https?:)?\/\//i, href);
  }
});

test("every picture the page names is one the build copies", () => {
  const names = [...page.querySelectorAll("img[src^='img/'], source[srcset^='img/']")].map((el) => (el.getAttribute("src") ?? el.getAttribute("srcset")).slice(4));
  assert.ok(names.length > 8);
  for (const name of names) assert.ok(["site/img", "docs/screenshots", "docs/brand"].some((dir) => existsSync(new URL(`../${dir}/${name}`, import.meta.url))), name);
});

test("the page stays short and shows nothing twice", () => {
  const pictures = [...page.querySelectorAll("img[src]")].map((el) => el.getAttribute("src"));
  assert.deepEqual(pictures.filter((src, i) => pictures.indexOf(src) !== i), []);
  const heads = [...page.querySelectorAll("h1, h2, h3, .points b, summary")].map((el) => el.textContent.trim().toLowerCase());
  assert.deepEqual(heads.filter((head, i) => heads.indexOf(head) !== i), []);
  const words = [...page.querySelectorAll("main, footer")].map((el) => el.textContent).join(" ").split(/\s+/).length;
  assert.ok(words < 1300, `${words} words`);
});
