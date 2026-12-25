import { afterEach, expect, it } from "vitest";
import { printInLight } from "./theme";

const root = document.documentElement;
let stop = () => {};
afterEach(() => {
  stop();
  delete root.dataset.theme;
});

it("prints a dark window in the light theme, and is dark again afterwards", () => {
  stop = printInLight();
  root.dataset.theme = "dark";
  window.dispatchEvent(new Event("beforeprint"));
  expect(root.dataset.theme).toBe("light");
  window.dispatchEvent(new Event("afterprint"));
  expect(root.dataset.theme).toBe("dark");
});

it("is dark again with the first key where nothing says that the dialog closed", () => {
  stop = printInLight();
  root.dataset.theme = "dark";
  window.dispatchEvent(new Event("beforeprint"));
  window.dispatchEvent(new Event("beforeprint"));
  window.dispatchEvent(new KeyboardEvent("keydown"));
  expect(root.dataset.theme).toBe("dark");
});
