// Formulas from chats, and what only looks like one.

import { expect, it } from "vitest";

import { chatMath } from "./chat-math";

it("reads a chat's formulas as the page's", () => {
  expect(chatMath("The area \\(\\pi r^2\\) of \\(r\\).")).toBe("The area $\\pi r^2$ of $r$.");
  expect(chatMath("So:\n\n\\[\na = b\n\\]\n\nand\n\n- one\n  \\[ x^2 \\]")).toBe("So:\n\n$$\na = b\n$$\n\nand\n\n- one\n  $$\n  x^2\n  $$");
});

it("leaves code, escaped words and prices alone", () => {
  const same = ["`\\(a\\)` and ``\\(b\\)``", "```tex\n\\(a\\)\n\\[\nx^2\n\\]\n```\n", "\\[a note\\]", "See \\[x^2\\] here", "Costs \\$5 (or more)", "\\($5\\)"];
  for (const text of same) expect(chatMath(text)).toBe(text);
});
