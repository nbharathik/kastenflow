// A page that is open when smart pages are turned on or off somewhere else (Settings → Plugins, the palette, an
// agent's request that was accepted) hears it, without a restart and without its screen being taken away meanwhile.

import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { usePlugins } from "../../plugins/registry";
import { forgetRunSwitch, loadRunSwitch, setRunSwitch, useRunSwitch } from "./run-switch";
import { FakeBackend } from "./test-support/fake-frame";

const PAGE = "library/a.md";
beforeEach(() => {
  forgetRunSwitch();
  usePlugins.setState({ on: { smart: false } });
});
afterEach(() => usePlugins.setState({ on: {} }));

it("asks again for a page when the plugin is turned on elsewhere", async () => {
  const backend = new FakeBackend();
  backend.running = false;
  await loadRunSwitch(backend, PAGE);
  expect(useRunSwitch.getState().pages).toEqual({ [PAGE]: false });
  backend.running = true;
  usePlugins.setState({ on: { smart: true } });
  // Until the answer is there the page keeps what it showed.
  expect(useRunSwitch.getState().pages).toEqual({ [PAGE]: false });
  await vi.waitFor(() => expect(useRunSwitch.getState().pages).toEqual({ [PAGE]: true }));
  backend.running = false;
  usePlugins.setState({ on: { smart: false } });
  await vi.waitFor(() => expect(useRunSwitch.getState().pages).toEqual({ [PAGE]: false }));
});

it("tells every page and the plugins when it is turned on from a page", async () => {
  const backend = new FakeBackend();
  backend.running = false;
  await loadRunSwitch(backend, PAGE);
  expect(await setRunSwitch(true, backend)).toBe(true);
  await vi.waitFor(() => expect(useRunSwitch.getState().pages).toEqual({ [PAGE]: true }));
  expect(usePlugins.getState().on.smart).toBe(true);
});
