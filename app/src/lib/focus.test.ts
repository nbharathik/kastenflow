import { afterEach, expect, it } from "vitest";

import { focusIsFree } from "./focus";

afterEach(() => document.body.replaceChildren());

it("a text in a tab that was put away no longer holds the focus", () => {
  document.body.innerHTML = '<div id="tab"><input /></div>';
  const field = document.querySelector("input")!;
  // Typed in, whatever the test browser knows of moving by keys.
  field.matches = (() => true) as unknown as typeof field.matches;
  field.focus();
  expect(focusIsFree()).toBe(false);
  document.getElementById("tab")!.style.display = "none";
  expect(document.activeElement).toBe(field);
  expect(focusIsFree()).toBe(true);
});
