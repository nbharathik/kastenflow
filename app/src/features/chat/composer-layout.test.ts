// The message box grows by the style sheet alone: one row to eight, a bar of one
// height, two rows of chips. jsdom lays nothing out, so this reads the style
// sheets the way the scan tests do and pins the declarations that do it.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = [join(process.cwd(), "src"), join(process.cwd(), "app", "src")].find((dir) => existsSync(join(dir, "main.tsx")))!;
const read = (path: string) => readFileSync(join(SRC, path), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** The text between the braces of the first rule whose selector line is exactly `selector`, nested rules included. */
function block(css: string, selector: string): string {
  const start = css.search(new RegExp(`^${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{`, "m"));
  if (start < 0) return "";
  let depth = 0;
  for (let i = css.indexOf("{", start); i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}" && --depth === 0) return css.slice(css.indexOf("{", start) + 1, i);
  }
  return "";
}

const composer = read("features/chat/composer.css");
const chips = read("features/chat/chips.css");
const changes = read("features/chat/changes/changes.css");

describe("the message box's size", () => {
  it("grows with its words to eight rows, then scrolls", () => {
    const box = block(composer, ".kasten-chat-composer");
    expect(box).toMatch(/field-sizing:\s*content/);
    expect(box).toMatch(/min-height:\s*calc\(1\.5em \+ 18px\)/);
    expect(box).toMatch(/max-height:\s*calc\(8 \* 1\.5em \+ 18px\)/);
    expect(box).toMatch(/overflow-y:\s*auto/);
    // Where the browser cannot, the same words give the height, held to the same eight rows.
    const fallback = block(composer, "@supports not (field-sizing: content)");
    expect(fallback).toMatch(/content:\s*attr\(data-text\)/);
    expect(fallback).toMatch(/max-height:\s*calc\(8 \* 1\.5em \+ 18px\)/);
  });

  it("measures nothing in the component", () => {
    const code = readFileSync(join(SRC, "features/chat/view/Composer.tsx"), "utf8");
    expect(code).not.toMatch(/MAX_HEIGHT|scrollHeight|useLayoutEffect|style\.height/);
  });

  it("keeps the bar at one height with or without a model picker", () => {
    const bar = block(composer, ".kasten-chat-composer-bar");
    expect(bar).toMatch(/height:\s*40px/);
    expect(bar).toMatch(/box-sizing:\s*border-box/);
  });

  it("wraps the chips to two rows and shortens a long one, so no button is cut off", () => {
    const row = block(composer, ".kasten-chat-chips");
    expect(row).toMatch(/flex-wrap:\s*wrap/);
    expect(row).toMatch(/max-height:\s*66px/);
    expect(row).toMatch(/overflow:\s*hidden auto/);
    const chip = block(composer, ".kasten-chat-chip");
    expect(chip).toMatch(/max-width:\s*min\(240px, 100%\)/);
    expect(chip).toMatch(/min-width:\s*0/);
  });

  it("opens the list a chip holds over the box, so the box does not grow", () => {
    expect(block(chips, ".kasten-chat-chip-list,\n.kasten-chat-ready")).toMatch(/position:\s*absolute/);
    const list = block(chips, ".kasten-chat-chip-list");
    expect(list).toMatch(/max-height:/);
    expect(list).toMatch(/overflow:\s*auto/);
  });

  it("opens the menus of + from the box, which does not clip them", () => {
    expect(composer).not.toMatch(/\.kasten-chat-add\s*\{[^}]*position:\s*relative/);
    expect(block(composer, ".kasten-chat-add")).toMatch(/position:\s*static/);
  });

  it("caps the staged changes the box has above it", () => {
    expect(block(changes, ".kasten-changes-view")).toMatch(/max-height:\s*min\(35vh,\s*320px\)/);
  });
});
