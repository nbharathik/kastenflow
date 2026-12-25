import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { checkDeckFrame, checkViewerPage, includePartials, secureDemo, secureDemoPage } from "./build-site.mjs";

test("a partial can include other partials, and each is put in place trimmed", () => {
  const files = { "a.html": "<a><!-- include b.html --></a>\n", "b.html": "<b><!-- include c.html --></b>\n\n", "c.html": "<c></c>\n" };
  assert.equal(includePartials("<main><!-- include a.html --><!-- include c.html --></main>", (file) => files[file]), "<main><a><b><c></c></b></a><c></c></main>");
});

test("partials that include each other are refused instead of looping", () => {
  assert.throws(() => includePartials("<!-- include a.html -->", () => "<!-- include a.html -->"), /too deeply/);
});

test("the browser demo allows its WebAssembly engine without enabling JavaScript eval", () => {
  const page = secureDemoPage('<html><head><script type="module" src="./assets/main.js"></script></head><body></body></html>');
  const policy = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(page)?.[1];
  assert.ok(policy, "a policy is inserted in the built page");
  assert.match(policy, /script-src 'self' 'wasm-unsafe-eval'/);
  assert.ok(!policy.includes("'unsafe-eval'"));
  assert.match(policy, /object-src 'none'/);
  assert.match(policy, /frame-src 'none'/);
  assert.ok(page.includes('src="./assets/main.js"'));
});

test("the demo build refuses scripts its policy would block", () => {
  assert.throws(() => secureDemoPage("<html><head><script>alert(1)</script></head></html>"), /inline script/);
});

test("the demo build refuses a page where the policy cannot be inserted", () => {
  assert.throws(() => secureDemoPage("<html><body></body></html>"), /head/);
});

test("every page of the demo gets the policy, and one that cannot have it stops the build", () => {
  const folder = mkdtempSync(join(tmpdir(), "demo-"));
  try {
    const page = '<html><head><script type="module" src="./assets/a.js"></script></head></html>';
    mkdirSync(join(folder, "deep/er"), { recursive: true });
    const pages = ["index.html", "presenter.html", "deep/er/PAGE.HTM"];
    for (const name of pages) writeFileSync(join(folder, name), page);
    writeFileSync(join(folder, "a.js"), "1");
    assert.deepEqual(secureDemo(folder).sort(), [...pages].sort());
    for (const name of pages) assert.equal(readFileSync(join(folder, name), "utf8"), secureDemoPage(page), name);
    assert.equal(readFileSync(join(folder, "a.js"), "utf8"), "1");
    writeFileSync(join(folder, "other.html"), "<p>No head</p>");
    assert.throws(() => secureDemo(folder), /other\.html.*head/);
    assert.throws(() => secureDemo(join(folder, "deep")), /index\.html/);
  } finally {
    rmSync(folder, { recursive: true });
  }
});

const VIEWER = `<html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; connect-src https://api.github.com; frame-src 'self'; base-uri 'none'; form-action 'none'; require-trusted-types-for 'script'" /><meta name="referrer" content="no-referrer" /><script type="module" src="./assets/main.js"></script></head></html>`;

test("the viewer is published only with a policy that keeps a token in", () => {
  checkViewerPage(VIEWER);
  const weaker = [
    [/<meta http[^>]+>/, "", /one policy/],
    ["https://api.github.com", "https://api.github.com https://example.com", /connect-src/],
    ["https://api.github.com", "'self' https://api.github.com", /connect-src/],
    ["script-src 'self'", "script-src 'self' 'unsafe-inline'", /script-src/],
    ["img-src 'self' blob: data:", "img-src https: data:", /img-src/],
    ["base-uri", "font-src data:; base-uri", /font-src/],
    ["frame-src 'self'", "frame-src https://example.com", /frame-src/],
    ["; require-trusted-types-for 'script'", "", /trusted-types/],
    ["no-referrer", "origin", /address/],
    ["</head>", "<script>1</script></head>", /inline script/],
  ];
  for (const [from, to, why] of weaker) assert.throws(() => checkViewerPage(VIEWER.replace(from, to)), why);
});

test("the frame that draws slides may run its engine and reach nothing else", () => {
  const frame = `<html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'" /><script type="module" src="./main.js"></script></head></html>`;
  checkDeckFrame(frame);
  const weaker = [
    [/<meta http[^>]+>/, "", /one policy/],
    ["connect-src 'self'", "connect-src 'self' https://api.github.com", /connect-src/],
    ["'wasm-unsafe-eval'", "'unsafe-eval'", /script-src/],
    ["img-src 'self' blob: data:", "img-src https:", /img-src/],
    ["</head>", "<script>1</script></head>", /inline script/],
  ];
  for (const [from, to, why] of weaker) assert.throws(() => checkDeckFrame(frame.replace(from, to)), why);
});
