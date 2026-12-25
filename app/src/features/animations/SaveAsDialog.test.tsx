// "Save as…": what is chosen is what is saved, a film says how far it is, and Cancel stops it.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { VaultClient } from "../../lib/vault/types";
import { useWorkspace } from "../workspace/store";
import { KeepAlive } from "./KeepAlive";
import { SaveAnimation } from "./SaveAsDialog";

const saves = vi.hoisted(() => ({ saveStill: vi.fn(), saveSteps: vi.fn(), saveFilm: vi.fn(), saveWebPage: vi.fn(), filmKindsHere: vi.fn() }));
vi.mock("./save-as", () => saves);

const PATH = "assets/ball.animation.svg";
const onClose = vi.fn();
const pick = (name: string) => fireEvent.click(screen.getByRole("radio", { name }));
const press = (name: string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));

beforeEach(async () => {
  vi.clearAllMocks();
  saves.filmKindsHere.mockResolvedValue(["webm", "gif"]);
  useWorkspace.setState({ client: {} as VaultClient });
});
afterEach(cleanup);
const open = () => act(async () => void render(<SaveAnimation path={PATH} onClose={onClose} />));

describe("saving an animation", () => {
  it("saves the picture that was chosen and closes", async () => {
    saves.saveStill.mockResolvedValue("Downloads/ball.svg");
    await open();
    pick("SVG");
    await press("Save");
    expect(saves.saveStill).toHaveBeenCalledWith({}, PATH, "svg", expect.any(AbortSignal));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("shows how far a film is, and Cancel stops it and leaves the dialog", async () => {
    let signal!: AbortSignal;
    saves.saveFilm.mockImplementation((_c, _p, _k, options: { signal: AbortSignal; onProgress: (n: number) => void }) => {
      signal = options.signal;
      options.onProgress(0.4);
      return new Promise((_, fail) => signal.addEventListener("abort", () => fail(new DOMException("Stopped", "AbortError"))));
    });
    await open();
    pick("Film");
    expect(screen.queryByRole("radio", { name: "MP4" })).toBeNull();
    await press("Save");
    expect(saves.saveFilm.mock.calls[0]![2]).toBe("webm");
    expect(screen.getByRole<HTMLProgressElement>("progressbar").value).toBe(0.4);
    await press("Cancel");
    expect(signal.aborted).toBe(true);
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("says that the program goes along in a web page, and why one could not be saved", async () => {
    saves.saveWebPage.mockRejectedValue(new Error("The disk is full."));
    await open();
    pick("Web page");
    screen.getByText(/The program and its numbers go along/);
    await press("Save");
    expect(screen.getByRole("alert").textContent).toContain("The disk is full.");
  });
});

describe("keeping animations alive in an exported page", () => {
  it("is offered only for a page that has one", () => {
    const onChange = vi.fn();
    const { rerender, container } = render(<KeepAlive markdown="words" checked={false} onChange={onChange} />);
    expect(container.childElementCount).toBe(0);
    rerender(<KeepAlive markdown={`![b](../${PATH})`} checked={false} onChange={onChange} />);
    const box = screen.getByRole<HTMLInputElement>("checkbox", { name: /Keep animations alive.*programs and numbers go along/ });
    expect(box.checked).toBe(false);
    fireEvent.click(box);
    expect(onChange).toHaveBeenCalledWith(true);
  });
});
