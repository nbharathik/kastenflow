// @vitest-environment jsdom
// The list of everything the presenter's window can do besides its four tools.

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { MoreMenu, type MoreMenuProps } from "./MoreMenu.tsx";
import { defaultLayout } from "./presenter-layout/layout.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

const props = (extra: Partial<MoreMenuProps> = {}): MoreMenuProps => ({
  controls: { layout: defaultLayout(), toggle: vi.fn(), toggleGallery: vi.fn(), toggleThen: vi.fn(), toggleSwap: vi.fn(), preset: vi.fn(), reset: vi.fn() } as unknown as MoreMenuProps["controls"],
  white: false,
  initial: { loop: false, auto: 0 },
  onOverview: vi.fn(),
  onKeys: vi.fn(),
  onResize: vi.fn(),
  scrolling: false,
  onScrolling: vi.fn(),
  ...extra,
});
const render = (given: MoreMenuProps) => act(async () => root.render(<MoreMenu {...given} />));
const row = (words: string) => [...document.querySelectorAll<HTMLElement>('[role^="menuitem"]')].find((item) => item.textContent?.includes(words));
const click = (element: HTMLElement | null | undefined) => act(async () => void element?.click());
const more = () => host.querySelector<HTMLElement>('button[aria-label="More"]');

it("leaves out what needs the show while there is none, and does what is picked and closes", async () => {
  const given = props();
  await render(given);
  await click(more());
  expect(row("White screen")).toBeUndefined();
  expect(row("Rehearse")).toBeUndefined();
  await click(row("All slides"));
  expect(given.onOverview).toHaveBeenCalledTimes(1);
  expect(row("All slides")).toBeUndefined();
});

it("asks the show for a setting, and remembers what was asked", async () => {
  const onLook = vi.fn();
  await render(props({ onLook, initial: { loop: true, auto: 0 } }));
  await click(more());
  await click(row("Show options"));
  expect(row("Loop")?.getAttribute("aria-checked")).toBe("true");
  await click(row("Loop"));
  expect(onLook).toHaveBeenCalledWith({ loop: false });
  expect(row("Loop")?.getAttribute("aria-checked")).toBe("false");
});
