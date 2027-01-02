// "Go to the chat message box" is the chat's (one of the window's two, or the Chat view's), never a panel's: a panel is its page's own.

import { afterEach, describe, expect, it } from "vitest";

import { focusComposer } from "../focus";

function box(parent: HTMLElement): HTMLTextAreaElement {
  const area = document.createElement("textarea");
  area.setAttribute("aria-label", "Message");
  parent.appendChild(area);
  return area;
}
const holder = (className: string) => {
  const el = document.createElement("div");
  el.className = className;
  document.body.appendChild(el);
  return el;
};

afterEach(() => void (document.body.innerHTML = ""));

describe("the chat's message box key", () => {
  it("goes to the chat's box although a panel's comes first on the page", () => {
    const panel = box(holder("kasten-ai-panels"));
    const chat = holder("kasten-chat-dock");
    chat.dataset.chat = "popup";
    const dock = box(chat);
    focusComposer();
    expect(document.activeElement).toBe(dock);
    expect(document.activeElement).not.toBe(panel);
  });

  it("does not take a panel's box when there is no chat (it opens one instead)", () => {
    const panel = box(holder("kasten-ai-panels"));
    focusComposer();
    expect(document.activeElement).not.toBe(panel);
  });
});
