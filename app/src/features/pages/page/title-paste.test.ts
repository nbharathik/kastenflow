import { describe, expect, it } from "vitest";

import { titleAndText } from "./title-paste";

const plain = (text: string) => ({ text, html: "" });

describe("a paste into the title", () => {
  it("is a title when it is a line, or a title that was wrapped", () => {
    expect(titleAndText(plain("Plans for the autumn"), true)).toBeNull();
    expect(titleAndText(plain("A long title of a paper\r\nthat goes on in a second line\n"), true)).toBeNull();
  });

  it("gives its first line to the title and the rest to the page", () => {
    expect(titleAndText(plain("# My talk\r\n\r\nOne.\r\n\r\n- a\r\n- b\r\n"), true)).toEqual({ title: "My talk", rest: plain("One.\r\n\r\n- a\r\n- b") });
    // Code keeps the spaces it begins with.
    expect(titleAndText(plain("Notes\n\n    code()\n"), true)?.rest.text).toBe("    code()");
  });

  it("goes into the page as a whole when it has no title of its own, or the title has words already", () => {
    const list = plain("- one\n- two\n\nMore.");
    expect(titleAndText(list, true)).toEqual({ title: null, rest: list });
    const paragraph = plain("words ".repeat(100));
    expect(titleAndText(paragraph, true)).toEqual({ title: null, rest: paragraph });
    const text = plain("My talk\n\nOne.");
    expect(titleAndText(text, false)).toEqual({ title: null, rest: text });
  });

  it("takes the first line out of formatted text", () => {
    const html = `<html><head><style>p{}</style></head><body><!--StartFragment--><div><h1><span>My  talk</span></h1><p>One <b>bold</b>.</p></div></body></html>`;
    const split = titleAndText({ text: "My talk\n\nOne bold.", html }, true)!;
    expect(split.title).toBe("My talk");
    expect(split.rest.text).toBe("One bold.");
    expect(split.rest.html.replace(/<!--.*?-->/g, "")).toBe("<div><p>One <b>bold</b>.</p></div>");
    // The first line is part of a paragraph: it is not torn out of it.
    const joined = { text: "My talk\n\nOne.", html: "<p>My talk<br><br>One.</p>" };
    expect(titleAndText(joined, true)?.title).toBe("My talk");
    const other = { text: "My talk\n\nOne.", html: "<p>Something else</p>" };
    expect(titleAndText(other, true)).toEqual({ title: null, rest: other });
  });
});
