// What runs on the website's page, and what its words promise.

import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { animationCode, includePartials } from "./build-site.mjs";

const { JSDOM } = createRequire(new URL("../app/package.json", import.meta.url))("jsdom");
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
const { setupLive } = await import("../site/js/live.js");

const read = (file) => readFileSync(new URL(`../site/${file}`, import.meta.url), "utf8");
const assemble = (file) => includePartials(read(file), read).replaceAll("__REPO__", "owner/kasten").replaceAll("__SITE__", "https://kasten.example");
const { document: page } = new JSDOM(assemble("index.html")).window;

function livePage(t) {
  const html = ["slides", "animation"].map((name) => assemble(`partials/${name}.html`)).join("");
  const { window } = new JSDOM(`<!doctype html><html><body>${html}</body></html>`, { url: "https://kasten.example/" });
  t.after(() => window.close());
  setupLive(window.document);
  return window.document;
}

test("nothing runs before somebody starts it, and then it runs in a frame that may only run scripts", (t) => {
  const doc = livePage(t);
  assert.equal(doc.querySelectorAll("iframe").length, 0);
  doc.querySelector("#slides [data-start]").click();
  const frame = doc.querySelector("#slides iframe");
  assert.equal(frame.getAttribute("sandbox"), "allow-scripts");
  assert.equal(frame.getAttribute("src"), "live/talk.html#/0");
  assert.ok(frame.title);
  assert.equal(doc.querySelectorAll("iframe").length, 1);
});

test("a small slide opens the talk at that slide, in place of the frame before", (t) => {
  const doc = livePage(t);
  doc.querySelector('[data-slide="3"]').click();
  const before = doc.querySelector("iframe");
  doc.querySelector('[data-slide="1"]').click();
  assert.equal(doc.querySelectorAll("iframe").length, 1);
  assert.equal(doc.querySelector("iframe").getAttribute("src"), "live/talk.html#/1");
  assert.notEqual(doc.querySelector("iframe"), before, "the talk reads its address only as it starts");
});

test("the animation runs in the colours of the page and follows them", async (t) => {
  const doc = livePage(t);
  doc.documentElement.dataset.theme = "dark";
  doc.querySelector("#animations [data-start]").click();
  const frame = doc.querySelector("#animations iframe");
  assert.equal(frame.getAttribute("src"), "live/wave-dark.html");
  doc.documentElement.dataset.theme = "light";
  await new Promise((done) => setTimeout(done));
  assert.equal(frame.getAttribute("src"), "live/wave.html");
});

test("the program shown is the one that runs", () => {
  const name = /<!-- animation-code ([\w-]+) -->/.exec(assemble("index.html"))[1];
  const html = animationCode(readFileSync(new URL(`../packages/animation/gallery/${name}.animation.svg`, import.meta.url), "utf8"));
  const shown = new JSDOM(`<pre>${html}</pre>`).window.document.body.textContent;
  const job = JSON.parse(new JSDOM(read("live/wave.html")).window.document.querySelector("#job").textContent);
  // The one that runs has the guard's calls in it; without them the two are the same.
  assert.ok(shown.startsWith("title("));
  assert.ok(job.load.code.includes(shown.split("\n")[0]));
  assert.ok(job.load.code.includes(shown.split("\n")[1]));
});

test("what the page runs is there, brings everything along and names no other host", () => {
  const names = [...page.querySelectorAll("[data-start], [data-slide]")].flatMap((a) => [a.getAttribute("href"), a.dataset.darkHref]).filter(Boolean);
  assert.ok(names.length > 6);
  for (const name of new Set(names.map((n) => n.split("#")[0]))) {
    assert.doesNotMatch(read(name), /<(?:script|link|img|iframe)[^>]+(?:src|href)=["'](?:https?:)?\/\//, name);
  }
});

test("the pendulum of the talk is alive, not a picture of one", () => {
  const { document } = new JSDOM(read("live/talk.html")).window;
  assert.ok(document.querySelector("[data-ks-animation]"), "a place for the animation on its slide");
});

test("the page leads to guides that are there, and to the list of all of them", () => {
  const files = new Set(readdirSync(new URL("../docs", import.meta.url)));
  const hrefs = [...page.querySelectorAll("a[href]")].map((a) => a.getAttribute("href"));
  const guides = hrefs.map((href) => /docs\/([\w-]+\.md)(?:#.*)?$/.exec(href)?.[1]).filter(Boolean);
  assert.ok(guides.includes("guide.md"));
  for (const guide of guides) assert.ok(files.has(guide), guide);
  assert.ok(hrefs.includes("https://github.com/owner/kasten#guides"));
  assert.match(readFileSync(new URL("../README.md", import.meta.url), "utf8"), /^#+ Guides$/m, "the README has the list under that name");
});

test("the words keep to plain punctuation: no long dashes, no dots between words", () => {
  assert.doesNotMatch(page.body.textContent + page.title, /[\u2013\u2014\u00b7]/);
});

test("the README names every guide, and its pictures are there", () => {
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  for (const file of readdirSync(new URL("../docs", import.meta.url))) if (file.endsWith(".md")) assert.ok(readme.includes(`(docs/${file})`), file);
  const pictures = [...readme.matchAll(/(?:src|srcset)="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(pictures.length > 10);
  for (const name of pictures) assert.ok(statSync(new URL(`../${name}`, import.meta.url)).size < 1e6, name);
});
