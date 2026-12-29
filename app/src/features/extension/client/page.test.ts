// What the extension reads from the page in the tab: the selection and the page
// without its scripts, styles and the like; the page itself is left as it was.

import { afterEach, describe, expect, it } from "vitest";

import { readPage } from "../../../../../browser-extension/src/page";

afterEach(() => {
  window.getSelection()?.removeAllRanges();
  document.body.innerHTML = "";
  document.title = "";
});

function page(): HTMLElement {
  document.title = "A guide";
  document.body.innerHTML = '<nav>Menu</nav><article><h1>Heading</h1><p id="p">Selected <b>words</b> here</p></article><script>x()</script><style>a{}</style><svg><circle/></svg><iframe src="about:blank"></iframe>';
  return document.getElementById("p")!;
}

describe("reading the page", () => {
  it("gives the selection as markup and as text", () => {
    const paragraph = page();
    const range = document.createRange();
    range.selectNodeContents(paragraph);
    window.getSelection()!.addRange(range);
    const read = readPage();
    expect(read.selectionText).toBe("Selected words here");
    expect(read.selectionHtml).toBe("Selected <b>words</b> here");
    expect(read.title).toBe("A guide");
  });

  it("has an empty selection when nothing is selected", () => {
    page();
    const read = readPage();
    expect([read.selectionHtml, read.selectionText]).toEqual(["", ""]);
  });

  it("gives the page without scripts, styles, frames and drawings, and leaves the page itself alone", () => {
    page();
    const read = readPage();
    expect(read.html).toContain("<article>");
    expect(read.html).toContain("Selected <b>words</b> here");
    for (const gone of ["<script", "<style", "<svg", "<iframe", "x()"]) expect(read.html, gone).not.toContain(gone);
    expect(read.text).toContain("Heading");
    expect(document.querySelector("script")).not.toBeNull();
    expect(document.querySelector("style")).not.toBeNull();
  });

  it("leaves out pictures written into the page as data, which would leave no room for the words", () => {
    document.body.innerHTML = `<p id="p">Words <img src="data:image/png;base64,${"A".repeat(5000)}" data-src="https://example.com/real.jpg"> and <img src="https://example.com/other.jpg"></p>`;
    const range = document.createRange();
    range.selectNodeContents(document.getElementById("p")!);
    window.getSelection()!.addRange(range);
    const read = readPage();
    for (const markup of [read.html, read.selectionHtml]) {
      expect(markup).toContain('<img data-src="https://example.com/real.jpg"> and <img src="https://example.com/other.jpg">');
      expect(markup.length).toBeLessThan(500);
    }
    expect(document.querySelector("img")!.src).toHaveLength("data:image/png;base64,".length + 5000);
  });

  /** What is kept of a selection from `from` to `to` in a page of `html`. */
  function selected(html: string, from: string, to = from): string {
    document.body.innerHTML = html;
    const range = document.createRange();
    range.setStart(document.querySelector(from)!, 0);
    const end = document.querySelector(to)!;
    range.setEnd(end, end.childNodes.length);
    window.getSelection()!.addRange(range);
    const before = document.body.innerHTML;
    const { selectionHtml } = readPage();
    // Nothing is marked or moved in the page for it.
    expect(document.body.innerHTML).toBe(before);
    return selectionHtml;
  }

  it("leaves out of a selection what the page does not show", () => {
    const style = "<style>.off { display: none } .blank { visibility: hidden } .back { visibility: visible }</style>";
    const html = `${style}<div id="all"><p>Seen <span class="off">not shown</span>one</p><p class="blank">nor this <img src="https://example.com/a.png"></p><div style="display:none"><p>nor that</p></div><p class="blank">not <b class="back">two</b></p><p hidden>nor these</p><script>x()</script></div>`;
    expect(selected(html, "#all")).toBe('<p>Seen one</p><p class="blank"><b class="back">two</b></p>');
  });

  it("gives a selection that starts and ends inside words, tags and all, as the browser copies it", () => {
    const html = '<div><p id="a">First <a href="https://example.com/x">link</a></p><ul><li>One<br>line</li></ul><p id="b">Last <i>words</i> here</p></div>';
    expect(selected(html, "#a", "#b")).toBe('<p id="a">First <a href="https://example.com/x">link</a></p><ul><li>One<br>line</li></ul><p id="b">Last <i>words</i> here</p>');
    window.getSelection()!.removeAllRanges();
    const range = document.createRange();
    range.setStart(document.querySelector("#a")!.firstChild!, 3);
    range.setEnd(document.querySelector("#b i")!.firstChild!, 4);
    window.getSelection()!.addRange(range);
    const whole = document.createElement("div");
    whole.append(range.cloneContents());
    expect(readPage().selectionHtml).toBe(whole.innerHTML);
    // Inside one run of words.
    range.setEnd(document.querySelector("#a")!.firstChild!, 5);
    expect(readPage().selectionHtml).toBe("st");
  });

  it("keeps the brackets around a reading, which a browser hides only because it draws the reading above", () => {
    const kept = selected('<p id="p"><ruby>漢<rp>(</rp><rt>kan</rt><rp>)</rp><rp>more</rp></ruby></p>', "#p");
    expect(kept).toContain("<ruby>漢<rp>(</rp><rt>kan</rt><rp>)</rp></ruby>");
  });

  it("gives the tags the page describes itself by, for Save as paper", () => {
    document.head.innerHTML = '<meta name="Citation_Title" content="Attention is all you need"><meta property="og:title" content="Og title"><meta name="empty" content=""><meta charset="utf-8"><script type="application/ld+json">{"@type":"ScholarlyArticle"}</script>';
    page();
    const read = readPage();
    expect(read.paper).toEqual({ meta: [["citation_title", "Attention is all you need"], ["og:title", "Og title"]], ld: ['{"@type":"ScholarlyArticle"}'] });
    // The page's markup still leaves its tags out, and the page itself keeps them.
    expect(read.html).not.toContain("citation_title");
    expect(document.querySelector("meta[name=Citation_Title]")).not.toBeNull();
    document.head.innerHTML = "";
  });

  it("keeps to a size: at most 400 tags of 6000 characters, 10 scripts of 100000", () => {
    const tags = Array.from({ length: 450 }, (_, i) => `<meta name="n${i}" content="${"x".repeat(7000)}">`).join("");
    const scripts = Array.from({ length: 12 }, () => '<script type="application/ld+json">{}</script>').join("") + `<script type="application/ld+json">${" ".repeat(100_001)}</script>`;
    document.head.innerHTML = tags + scripts;
    page();
    const paper = readPage().paper!;
    expect(paper.meta).toHaveLength(400);
    expect(paper.meta[0]![1]).toHaveLength(6000);
    expect(paper.ld).toHaveLength(10);
    document.head.innerHTML = "";
  });

  it("has no tags to give for a page that has none", () => {
    page();
    expect(readPage().paper).toEqual({ meta: [], ld: [] });
  });
});
