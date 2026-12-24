import { describe, expect, it } from "vitest";

import { readNote } from "../core/note";
import { makeCapture, newId, sharedText, yamlText } from "./file";
import { splitCapture } from "./title";

const now = new Date(2026, 9, 7, 9, 5, 3);

describe("a capture's title", () => {
  it.each([
    ["Buy a new tent.", "Buy a new tent", ""],
    ["Idea\n\nMore about it\nand more", "Idea", "More about it\nand more\n"],
    ["- [ ] Call Sam", "Call Sam", "- [ ] Call Sam\n"],
    ["https://example.com/a", "https://example.com/a", "https://example.com/a\n"],
    ["See [[Trip plan]]", "See Trip plan", "See [[Trip plan]]\n"],
    ["Wait...", "Wait...", ""],
    ["  \n ", "Quick note", ""],
    ["**Bold** start", "Bold start", ""],
    ["2) second", "second", "2) second\n"],
    [
      "The harbour was quiet today. We walked along the wall until the lighthouse came on and then went home to cook.",
      "The harbour was quiet today",
      "We walked along the wall until the lighthouse came on and then went home to cook.\n",
    ],
    [
      "A very long line that never ends a sentence and goes on past what any title could be, so it is cut",
      "A very long line that never ends a sentence and goes on past what any title…",
      "A very long line that never ends a sentence and goes on past what any title could be, so it is cut\n",
    ],
  ])("%j", (text, title, body) => {
    expect(splitCapture(text)).toEqual({ title, body });
  });
});

describe("a capture's file", () => {
  it("is a card in the inbox, with its own name and moment", () => {
    const capture = makeCapture("Tents: which one?\nThe green one", { now, id: "01K5Y2WE1C0MEPAGE000000001" });
    expect(capture.path).toBe("inbox/web/2026-10-07-090503-01K5Y2WE1C0MEPAGE000000001.md");
    const zone = /T09:05:03([+-]\d\d:\d\d)$/m.exec(capture.text)![1];
    expect(capture.text).toBe(
      `---\nid: 01K5Y2WE1C0MEPAGE000000001\ntitle: "Tents: which one?"\ntype: card\ncreated: 2026-10-07T09:05:03${zone}\nupdated: 2026-10-07T09:05:03${zone}\ncapture: web\n---\nThe green one\n`,
    );
  });

  it("keeps a journal line whole and says which day it is for", () => {
    const capture = makeCapture("Went for a walk.", { now, day: "2026-10-06" });
    const { info, body } = readNote(capture.path, "s", capture.text);
    expect([info.journal, info.title, body]).toEqual(["2026-10-06", "Went for a walk", "Went for a walk.\n"]);
  });

  it("keeps a shared link as the desktop app keeps one", () => {
    const text = sharedText({ title: "A good read", text: "A good read https://example.com/post?a=1#b" });
    expect(text).toBe("A good read\nhttps://example.com/post?a=1#b");
    const { info, body } = readNote("inbox/web/x.md", "s", makeCapture(text, { now }).text);
    expect(info).toMatchObject({ title: "A good read", url: "https://example.com/post?a=1#b", tags: ["capture"], props: { site: "example.com", captured: "2026-10-07", via: "web" } });
    expect(body).toBe("https://example.com/post?a=1#b\n");
    expect(sharedText({ title: "T", text: "words", url: "https://a.b/" })).toBe("T\nwords\nhttps://a.b/");
  });

  it("reads back whatever was typed", () => {
    for (const title of ['He said: "no" # really', "- dash", "yes", "1.5", "2026-10-07", "it's", "back\\slash", "émoji 🎒", "@at", "a: b", "ends:", "{x}", "'q'"]) {
      expect(readNote("x.md", "s", `---\ntitle: ${yamlText(title)}\n---\n`).info.title, title).toBe(title);
    }
    const body = "\n---\nid: other\n---\n<script>";
    expect(readNote("x.md", "s", makeCapture(`Title\n${body}`, { now }).text).info.title).toBe("Title");
  });

  it("has an id that sorts by time and never repeats", () => {
    expect(newId(1469918176385).slice(0, 10)).toBe("01ARYZ6S41");
    expect(new Set(Array.from({ length: 1000 }, () => newId(5))).size).toBe(1000);
  });
});
