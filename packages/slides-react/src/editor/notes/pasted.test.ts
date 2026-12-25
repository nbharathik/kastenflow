import { afterEach, describe, expect, it, vi } from "vitest";

import { asBlocks, insertWords } from "./pasted.ts";

const box = (html: string, at: string): void => {
  // Test markup only, written here.
  document.body.innerHTML = html;
  document.getSelection()?.collapse(document.querySelector(at)!.firstChild, 1);
};

afterEach(() => {
  document.body.innerHTML = "";
  Reflect.deleteProperty(document, "execCommand");
});

describe("words pasted into the notes", () => {
  it("puts many lines in at once, and a few as text", () => {
    const command = vi.fn(() => true);
    Object.assign(document, { execCommand: command });
    const lines = Array.from({ length: 1000 }, (_, i) => `line ${i}`);
    box("<p>One</p>", "p");
    insertWords("two\nlines");
    insertWords(lines.join("\r\n"));
    box("<ul><li>One</li></ul>", "li");
    insertWords(lines.join("\n"));
    box("<pre><code>One</code></pre>", "code");
    insertWords(lines.join("\n"));
    expect(command.mock.calls).toEqual([
      ["insertText", false, "two\nlines"],
      ["insertHTML", false, lines.map((line) => `<p>${line}</p>`).join("")],
      ["insertHTML", false, lines.map((line) => `<li>${line}</li>`).join("")],
      ["insertHTML", false, `<pre>${lines.join("\n")}</pre>`],
    ]);
  });

  it("keeps marks as the characters they are, and empty lines", () => {
    expect(asBlocks(["a <img src=x onerror=y> & b", "", "&lt;"], "p")).toBe("<p>a &lt;img src=x onerror=y> &amp; b</p><p><br></p><p>&amp;lt;</p>");
    expect(asBlocks(["one", " ", "two"], "li")).toBe("<li>one</li><li>two</li>");
  });
});
