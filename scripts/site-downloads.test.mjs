// The website's downloads: every link ends at a file that a release really has.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { linkFiles, setupDownloads, systemOf } from "../site/js/downloads.js";

const { JSDOM } = createRequire(new URL("../app/package.json", import.meta.url))("jsdom");
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const html = read("site/partials/download.html").replaceAll("__REPO__", "owner/kasten");
const PAGE = "https://github.com/owner/kasten/releases/latest";

/** The files of a release, by the names its notes give them. */
const named = [...read(".github/release-notes.md").matchAll(/^\| (.+?) \| `([^`]+)`/gm)].map(([, system, name]) => ({
  system,
  name: name.replace("*", name.includes("-*") ? "1.2.3-1" : "1.2.3"),
}));
const names = [...named.map(({ name }) => name), "KastenFlow_1.2.3_x64_en-US.msi"];
const release = (from = "https://github.com/owner/kasten/releases/download/v1.2.3/") => ({
  tag_name: "v1.2.3",
  // A signature beside each, as the real one has.
  assets: names.flatMap((name) => [`${name}.sig`, name]).map((name) => ({ name, browser_download_url: from + name })),
});

function section(t) {
  const { window } = new JSDOM(`<!doctype html><body>${html}</body>`, { url: "https://kasten.example/" });
  t?.after(() => window.close());
  return window.document.querySelector("#download");
}
const links = (el) => [...el.querySelectorAll("[data-file]")];

test("there is a download for every system the release's notes name", () => {
  const el = section();
  assert.deepEqual([...el.querySelectorAll("[data-os]")].map((li) => li.dataset.os), ["windows", "mac", "linux"]);
  assert.equal(named.length, 5);
  for (const name of names) assert.equal(links(el).filter((link) => name.endsWith(link.dataset.file)).length, 1, name);
  assert.equal(links(el).length, names.length);
});

test("the links lead to the files of the latest release, and the page says which one it is", () => {
  const el = section();
  linkFiles(el, release());
  for (const link of links(el)) {
    const file = link.href.split("/").pop();
    assert.ok(link.href.startsWith("https://github.com/owner/kasten/releases/download/v1.2.3/"), link.href);
    assert.ok(names.includes(file) && file.endsWith(link.dataset.file), file);
  }
  assert.equal(el.querySelector("[data-version]").textContent, "Version 1.2.3");
});

test("a file from anywhere else is not taken, and a release without one keeps the link to its page", () => {
  const away = section();
  linkFiles(away, release("https://elsewhere.example/"));
  for (const link of links(away)) assert.equal(link.href, PAGE);
  const el = section();
  linkFiles(el, { tag_name: "nightly", assets: [] });
  for (const link of links(el)) assert.equal(link.href, PAGE);
  assert.equal(el.querySelector("[data-version]").textContent, "The latest version");
});

test("without an answer every link still leads to the release's page", async (t) => {
  const el = section(t);
  const saved = { window: globalThis.window, fetch: globalThis.fetch };
  t.after(() => Object.assign(globalThis, saved));
  globalThis.window = {};
  let asked = "";
  globalThis.fetch = async (url) => {
    asked = url;
    throw new Error("offline");
  };
  await setupDownloads(el);
  assert.equal(asked, "https://api.github.com/repos/owner/kasten/releases/latest");
  for (const link of links(el)) assert.equal(link.href, PAGE);
});

test("the visitor's own system is known, and a phone is none of them", () => {
  const agent = (userAgent, more = {}) => systemOf({ userAgent, ...more });
  assert.equal(agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64)"), "windows");
  assert.equal(agent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"), "mac");
  assert.equal(agent("Mozilla/5.0 (X11; Linux x86_64)"), "linux");
  assert.equal(agent("Mozilla/5.0 (Linux; Android 15; Pixel 9) Mobile"), null);
  assert.equal(agent("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)"), null);
  assert.equal(agent("Mozilla/5.0", { userAgentData: { platform: "Windows" } }), "windows");
});
