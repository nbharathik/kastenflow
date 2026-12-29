// A Studio whose code froze the window while it loaded is not started again by the next run of the app:
// the person is told, can look at the code, and starts it on purpose.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../lib/api", () => ({ inTauri: () => true }));
vi.mock("../smart/vault-changes", () => ({ onVaultChange: () => () => {} }));
vi.mock("../smart/SmartFrame", () => ({
  SmartFrame: (props: { onLoaded?: (frame: string) => void }) => (
    <button type="button" onClick={() => props.onLoaded?.("frame-secret")}>
      the frame
    </button>
  ),
}));
vi.mock("./ViewSource", () => ({ ViewSource: ({ version }: { version: string }) => <p>the code {version.slice(0, 1)}</p> }));
vi.mock("./studio-backend", () => ({
  studioInfo: vi.fn(),
  studioAllowRun: vi.fn(),
  studioFrameLoaded: vi.fn(),
  studioRunAnyway: vi.fn(),
  studioReadFile: vi.fn(),
  studioBackend: { errors: vi.fn().mockResolvedValue({ records: [] }) },
}));

import type { NoteMeta } from "../../lib/vault/types";
import { studioFrameLoaded, studioInfo, studioRunAnyway, type StudioPageInfo } from "./studio-backend";
import { StudioView } from "./StudioView";

const PROJECT = { path: "projects/lens/_project.md", title: "Lens" } as NoteMeta;
const INFO: StudioPageInfo = {
  id: "studio_lens",
  folder: "lens",
  path: PROJECT.path,
  title: "Lens",
  ready: true,
  problems: [],
  files: [{ path: "app/index.html", size: 40 }],
  totalBytes: 40,
  apps: [],
  hash: "a".repeat(64),
  allowed: true,
  unfinished: false,
};

const show = async () => {
  render(<StudioView project={PROJECT} />);
  await act(async () => {});
};

beforeEach(() => {
  vi.mocked(studioInfo).mockReset();
  vi.mocked(studioFrameLoaded).mockReset().mockResolvedValue(undefined);
  vi.mocked(studioRunAnyway).mockReset().mockResolvedValue(undefined);
});
afterEach(cleanup);

describe("a Studio that did not finish loading last time", () => {
  it("is not started again: it says why, and offers the code and a way to run it anyway", async () => {
    vi.mocked(studioInfo).mockResolvedValue({ ...INFO, unfinished: true });
    await show();
    expect(screen.queryByRole("button", { name: "the frame" })).toBeNull();
    expect(screen.getByText(/did not finish loading the last time it ran/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "View the code" })).toBeTruthy();
    // Nothing offers to run it except the one choice that says so.
    expect(screen.queryByRole("button", { name: "Run" })).toBeNull();
  });

  it("starts when the person says so, and not before", async () => {
    vi.mocked(studioInfo).mockResolvedValueOnce({ ...INFO, unfinished: true }).mockResolvedValue(INFO);
    await show();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Run anyway" })));
    await act(async () => {});
    expect(studioRunAnyway).toHaveBeenCalledWith(PROJECT.path);
    expect(screen.getByRole("button", { name: "the frame" })).toBeTruthy();
  });
});

describe("a Studio that is swapped for another in the same view", () => {
  it("shows nothing of the first while the second is being read", async () => {
    vi.mocked(studioInfo)
      .mockResolvedValueOnce({ ...INFO, unfinished: true })
      .mockReturnValue(new Promise(() => {}));
    const view = render(<StudioView project={PROJECT} />);
    await act(async () => {});
    expect(screen.getByText(/did not finish loading the last time it ran/)).toBeTruthy();
    view.rerender(<StudioView project={{ path: "projects/other/_project.md", title: "Other" } as NoteMeta} />);
    await act(async () => {});
    expect(screen.queryByText(/did not finish loading the last time it ran/)).toBeNull();
  });
});

describe("a Studio that loads", () => {
  it("tells the app its document loaded, so nothing is left unfinished", async () => {
    vi.mocked(studioInfo).mockResolvedValue(INFO);
    await show();
    expect(studioFrameLoaded).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "the frame" })));
    expect(studioFrameLoaded).toHaveBeenCalledWith("frame-secret");
  });
});

describe("the code a person looks at before they allow it", () => {
  it("is told which code the question is about", async () => {
    vi.mocked(studioInfo).mockResolvedValue({ ...INFO, allowed: false });
    await show();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "View the code" })));
    expect(screen.getByText("the code a")).toBeTruthy();
  });
});
