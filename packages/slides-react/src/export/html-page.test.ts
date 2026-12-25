import { describe, expect, it } from "vitest";

import { type PageParts, jsonForScript, pagePieces } from "./html-page.ts";

const pageOf = (parts: PageParts): string => pagePieces(parts).join("");

describe("the page as text", () => {
  const page = pageOf({ title: 'A "talk" <on> tools & more', language: "da", css: ".a{b:c}", slides: '<div class="reveal"></div>', data: { text: "</script><b>" }, script: "var a = 1;" });

  it("is a page with its title, styles, stage, data and script all inline", () => {
    expect(page.startsWith("<!doctype html>")).toBe(true);
    expect(page).toContain('<html lang="da">');
    expect(page).toContain("<title>A &quot;talk&quot; &lt;on&gt; tools &amp; more</title>");
    expect(page).toContain(".a{b:c}");
    expect(page).toContain('<div class="ks-show" role="application"');
    expect(page).toContain('<div class="reveal"></div>');
    expect(page).toContain('<div class="ks-show-chrome"></div>');
    expect(page).toContain('<script type="application/json" id="ks-data">');
    expect(page).toContain("<script>var a = 1;</script>");
    expect(page).toContain("<noscript>");
  });

  it("has nothing from outside", () => {
    expect(page).not.toMatch(/(?:src|href)=["']https?:/);
    expect(page).not.toMatch(/<link\b/);
    expect(page).not.toMatch(/@import/);
  });

  it("keeps data from ending its script", () => {
    const start = page.indexOf('id="ks-data">') + 'id="ks-data">'.length;
    const json = page.slice(start, page.indexOf("</script>", start));
    expect(JSON.parse(json)).toEqual({ text: "</script><b>" });
    expect(json).not.toContain("<");
  });

  it("has its pictures at the end of its facts, each a piece of its own", () => {
    const pictures = ["data:image/png;base64,AA==", "data:image/png;base64,BB=="];
    const parts = { title: "t", language: null, css: "", slides: "", data: { count: 2 }, pictures: pictures.map((picture) => JSON.stringify(picture)), script: "" };
    const pieces = pagePieces(parts);
    expect(pieces).toEqual(expect.arrayContaining(parts.pictures));
    const dom = new DOMParser().parseFromString(pieces.join(""), "text/html");
    expect(JSON.parse(dom.getElementById("ks-data")?.textContent ?? "")).toEqual({ count: 2, images: pictures });
    const none = new DOMParser().parseFromString(pageOf({ ...parts, pictures: [] }), "text/html");
    expect(JSON.parse(none.getElementById("ks-data")?.textContent ?? "")).toEqual({ count: 2, images: [] });
  });

  it("writes json without the characters a script cannot hold", () => {
    expect(jsonForScript({ a: "<!--", b: "  " })).toBe('{"a":"\\u003c!--","b":"\\u2028\\u2029"}');
  });

  it("keeps styles from ending their element", () => {
    expect(pageOf({ title: "t", language: null, css: "a{}</style><script>x</script>", slides: "", data: {}, script: "" })).not.toMatch(/<\/style><script>x/);
  });
});
