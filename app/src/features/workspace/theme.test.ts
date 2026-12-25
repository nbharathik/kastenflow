import { afterEach, expect, it } from "vitest";

import { printInLight } from "./theme";

afterEach(() => void delete document.documentElement.dataset.theme);

it("prints in the light colours, and gives the window its own back", () => {
  const { dataset } = document.documentElement;
  dataset.theme = "dark";
  printInLight(() => "dark");
  window.dispatchEvent(new Event("beforeprint"));
  expect(dataset.theme).toBe("light");
  window.dispatchEvent(new Event("afterprint"));
  expect(dataset.theme).toBe("dark");
});
