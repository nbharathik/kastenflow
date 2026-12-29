import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  desktop: true,
  invoke: vi.fn(),
  plain: vi.fn(),
  back: vi.fn(),
  scale: [] as (() => void)[],
  stopScale: vi.fn(),
  fullscreen: vi.fn((_on?: boolean) => Promise.resolve()),
  // What the window reports about itself; left undefined, the window cannot say (older runtime) and the show fills the display again.
  state: {} as { full?: boolean; window?: { width: number; height: number }; monitor?: { width: number; height: number } },
}));

vi.mock("@tauri-apps/api/core", () => ({ invoke: (...args: unknown[]) => mocks.invoke(...args) }));
vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({
    setFullscreen: mocks.fullscreen,
    ...(mocks.state.full === undefined ? {} : { isFullscreen: () => Promise.resolve(mocks.state.full) }),
    ...(mocks.state.window ? { outerSize: () => Promise.resolve(mocks.state.window) } : {}),
    onScaleChanged: (run: () => void) => {
      mocks.scale.push(run);
      return Promise.resolve(mocks.stopScale);
    },
  }),
  currentMonitor: () => Promise.resolve(mocks.state.monitor ? { size: mocks.state.monitor } : null),
}));
vi.mock("./api", () => ({ inTauri: () => mocks.desktop, inWindow: () => mocks.desktop }));
vi.mock("./fullscreen", () => ({
  fillScreen: async (onLeft: () => void) => {
    mocks.plain(onLeft);
    return mocks.back;
  },
}));

import { PRESENT_ON_KEY, fillShowScreen, flipShowScreen, presentScreens, readPresentOn, writePresentOn } from "./present-screen";

beforeEach(() => {
  localStorage.clear();
  mocks.desktop = true;
  mocks.state = {};
  mocks.scale.length = 0;
  for (const mock of [mocks.invoke, mocks.plain, mocks.back, mocks.stopScale, mocks.fullscreen]) mock.mockClear();
  mocks.invoke.mockResolvedValue(undefined);
});

describe("Present on", () => {
  it("is automatic until a choice is made, and the choice is kept for this computer", () => {
    expect(readPresentOn()).toBe("auto");
    writePresentOn("here");
    expect(localStorage.getItem(PRESENT_ON_KEY)).toBe("here");
    expect(readPresentOn()).toBe("here");
    writePresentOn("name:DELL U2720Q");
    expect(readPresentOn()).toBe("name:DELL U2720Q");
    expect(presentScreens.chosen()).toBe("name:DELL U2720Q");
  });

  it("is another for another set of displays, and is where a running show was moved to", async () => {
    const attach = async (...names: string[]) => {
      mocks.invoke.mockImplementation(async (command: string) => (command === "present_screens" ? names.map((label, i) => ({ label, primary: i === 0, current: i === names.length - 1 })) : command === "present_displays" ? names : undefined));
      await presentScreens.displays();
    };
    await attach("Laptop", "Projector");
    await presentScreens.swap?.();
    await vi.waitFor(() => expect(readPresentOn()).toBe("name:Projector"));
    await attach("Laptop", "Desk");
    writePresentOn("here");
    await attach("Projector", "Laptop");
    expect(readPresentOn()).toBe("name:Projector");
    await attach("Laptop");
  });

  it("ignores a stored value that is not a choice", () => {
    localStorage.setItem(PRESENT_ON_KEY, "everywhere");
    expect(readPresentOn()).toBe("auto");
    localStorage.setItem(PRESENT_ON_KEY, "name:");
    expect(readPresentOn()).toBe("auto");
  });

  it("is chosen through the host's screens", () => {
    presentScreens.choose("here");
    expect(readPresentOn()).toBe("here");
  });

  it("lists the displays the app knows, and none when it cannot say", async () => {
    mocks.invoke.mockResolvedValueOnce(["Built-in", "Projector"]);
    await expect(presentScreens.displays()).resolves.toEqual(["Built-in", "Projector"]);
    expect(mocks.invoke).toHaveBeenCalledWith("present_displays");
    mocks.invoke.mockRejectedValueOnce(new Error("no"));
    await expect(presentScreens.displays()).resolves.toEqual([]);
  });
});

describe("moving a running show", () => {
  it("swaps, moves to a display by name, lists and identifies through the app", async () => {
    writePresentOn("here");
    await presentScreens.swap?.();
    expect(mocks.invoke).toHaveBeenCalledWith("present_move", { target: "swap" });
    await presentScreens.moveTo?.("Projector");
    expect(mocks.invoke).toHaveBeenCalledWith("present_move", { target: "name:Projector" });
    mocks.invoke.mockResolvedValueOnce([{ label: "Built-in", primary: true, current: true }]);
    await expect(presentScreens.list?.()).resolves.toEqual([{ label: "Built-in", primary: true, current: true }]);
    await presentScreens.identify?.();
    expect(mocks.invoke).toHaveBeenLastCalledWith("present_identify");
    // The app could not say where the show went, so the choice stays.
    expect(readPresentOn()).toBe("here");
  });

  it("does not throw when the app cannot", async () => {
    mocks.invoke.mockRejectedValue(new Error("no"));
    await expect(presentScreens.swap?.()).resolves.toBeUndefined();
    await expect(presentScreens.list?.()).resolves.toEqual([]);
  });

  it("asks the app to look again when the window's display changes, before it fills the display it is on", async () => {
    const order: string[] = [];
    mocks.invoke.mockImplementation((name: string) => {
      order.push(name);
      return Promise.resolve();
    });
    mocks.fullscreen.mockImplementation((on?: boolean) => {
      order.push(`full:${on}`);
      return Promise.resolve();
    });
    await fillShowScreen(() => {});
    order.length = 0;
    mocks.scale[0]!();
    await vi.waitFor(() => expect(order).toEqual(["present_check", "full:false", "full:true"]));
  });
});

describe("filling the screen for a show", () => {
  it("moves the window to the display chosen before it fills it, and puts it back after", async () => {
    writePresentOn("name:Projector");
    const order: string[] = [];
    mocks.invoke.mockImplementation((name: string) => {
      order.push(name);
      return Promise.resolve();
    });
    mocks.plain.mockImplementation(() => order.push("fill"));
    const onLeft = vi.fn();
    const leave = await fillShowScreen(onLeft);
    expect(mocks.invoke).toHaveBeenCalledWith("present_enter", { choice: "name:Projector" });
    expect(order).toEqual(["present_displays", "present_enter", "fill"]);
    expect(mocks.plain).toHaveBeenCalledWith(onLeft);
    leave();
    expect(mocks.back).toHaveBeenCalledTimes(1);
    expect(mocks.invoke).toHaveBeenLastCalledWith("present_leave");
    expect(mocks.stopScale).toHaveBeenCalledTimes(1);
  });

  it("still fills the screen where the display cannot be chosen", async () => {
    mocks.invoke.mockRejectedValue(new Error("no"));
    const leave = await fillShowScreen(() => {});
    expect(mocks.plain).toHaveBeenCalledTimes(1);
    expect(() => leave()).not.toThrow();
  });

  it("fills the page's own screen in a browser, and asks the app for nothing", async () => {
    mocks.desktop = false;
    const leave = await fillShowScreen(() => {});
    expect(mocks.plain).toHaveBeenCalledTimes(1);
    expect(mocks.invoke).not.toHaveBeenCalled();
    leave();
    expect(mocks.back).toHaveBeenCalledTimes(1);
  });

  it("fills the new display again when the window's display changes during the show (another scale), and not after it", async () => {
    const leave = await fillShowScreen(() => {});
    expect(mocks.scale).toHaveLength(1);
    mocks.scale[0]!();
    await vi.waitFor(() => expect(mocks.fullscreen.mock.calls).toEqual([[false], [true]]));
    leave();
    expect(mocks.stopScale).toHaveBeenCalled();
  });

  it("does not bounce full screen when the window already fills its display, and looks once for a burst of scale changes", async () => {
    mocks.state = { full: true, window: { width: 3840, height: 2160 }, monitor: { width: 3840, height: 2160 } };
    const leave = await fillShowScreen(() => {});
    mocks.fullscreen.mockClear();
    mocks.invoke.mockClear();
    mocks.scale[0]!();
    mocks.scale[0]!();
    mocks.scale[0]!();
    await vi.waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith("present_check"));
    await vi.waitFor(() => expect(mocks.invoke).toHaveBeenCalledTimes(1));
    expect(mocks.fullscreen).not.toHaveBeenCalled();
    leave();
  });

  it("fills the display again when the window is full screen but not the size of its display (stale bounds)", async () => {
    mocks.state = { full: true, window: { width: 2560, height: 1440 }, monitor: { width: 3840, height: 2160 } };
    const leave = await fillShowScreen(() => {});
    mocks.scale[0]!();
    await vi.waitFor(() => expect(mocks.fullscreen.mock.calls).toEqual([[false], [true]]));
    leave();
  });

  it("leaves the window alone when the person took it out of full screen with the F key", async () => {
    mocks.state = { full: false };
    const leave = await fillShowScreen(() => {});
    mocks.scale[0]!();
    await vi.waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith("present_check"));
    await Promise.resolve();
    expect(mocks.fullscreen).not.toHaveBeenCalled();
    leave();
  });

  it("does not fill again when the app itself moved the show and filled the new display", async () => {
    mocks.invoke.mockImplementation((name: string) => Promise.resolve(name === "present_check" ? true : undefined));
    const leave = await fillShowScreen(() => {});
    mocks.scale[0]!();
    await vi.waitFor(() => expect(mocks.invoke).toHaveBeenCalledWith("present_check"));
    await Promise.resolve();
    expect(mocks.fullscreen).not.toHaveBeenCalled();
    leave();
  });
});

describe("the F key during a show", () => {
  it("flips the window's full screen and never asks the app to end the show or move it back", async () => {
    mocks.state = { full: true };
    await flipShowScreen();
    expect(mocks.fullscreen).toHaveBeenLastCalledWith(false);
    mocks.state = { full: false };
    await flipShowScreen();
    expect(mocks.fullscreen).toHaveBeenLastCalledWith(true);
    expect(mocks.invoke).not.toHaveBeenCalled();
  });
});
