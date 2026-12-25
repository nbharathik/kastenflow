import { beforeEach, describe, expect, it, vi } from "vitest";

import { useNoticeLog } from "../../workspace/notices";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import type { Writer } from "../types";
import { choicesOf, pagesFrom } from "./choices";
import { goOnInNotice, howFar, runExport, useExportRun } from "./run";

const write = vi.hoisted(() => vi.fn<Writer>());
vi.mock("../markdown", () => ({ write }));

class Saving extends MemoryVault {
  saved: string[] = [];
  override async saveDownload(name: string): Promise<string> {
    this.saved.push(name);
    return `/home/ann/Downloads/${name}`;
  }
}

let vault: Saving;
const order = async () => {
  await useWorkspace.getState().connect({ client: vault });
  return { client: vault, pages: pagesFrom(useWorkspace.getState().notes, "library/plan.md")[0]!, choices: choicesOf({ format: "markdown" }), set: null };
};
const toasts = () => useWorkspace.getState().toasts;

beforeEach(() => {
  vault = new Saving({ "library/plan.md": "---\nid: a\ntitle: Plan\n---\nPack a towel.\n" });
  useWorkspace.setState({ toasts: [] });
  useNoticeLog.setState({ list: [] });
  write.mockReset().mockImplementation(async (set) => ({ name: "Plan", files: [{ name: "Plan.md", bytes: new Uint8Array([35]), type: "text/markdown" }], set }));
});

describe("an export under way", () => {
  it("saves the file, and offers to open it and to show it in its folder", async () => {
    expect(await runExport(await order())).toBeNull();
    expect(vault.saved).toEqual(["Plan.md"]);
    expect(toasts()).toMatchObject([{ text: "Saved Plan.md", action: { label: "Open" }, also: { label: "Show in folder" } }]);
    expect(useExportRun.getState().run).toBeNull();
  });

  it("goes on in a notice when the dialog closes, which goes when it is done", async () => {
    let finish = () => {};
    write.mockImplementationOnce(async (_set, _choices, job) => {
      await new Promise<void>((done) => (finish = done));
      job.progress?.({ doing: "Writing the file", done: 1, total: 4 });
      expect(toasts()[0]!.text).toBe("Exporting Plan: Writing the file, 2 of 4");
      return { name: "Plan", files: [{ name: "Plan.md", bytes: new Uint8Array([35]), type: "text/markdown" }] };
    });
    const running = runExport(await order());
    await vi.waitFor(() => expect(write).toHaveBeenCalled());
    goOnInNotice();
    expect(toasts()).toMatchObject([{ busy: true, action: { label: "Cancel" } }]);
    expect(await runExport(await order())).toMatch(/still going on/);
    goOnInNotice();
    finish();
    expect(await running).toBeNull();
    expect(toasts().map((t) => t.text)).toEqual(["Saved Plan.md"]);
    expect(useNoticeLog.getState().list.map((t) => t.text)).toEqual(["Saved Plan.md"]);
  });

  it("saves nothing once it is cancelled", async () => {
    write.mockImplementationOnce(async (_set, _choices, { signal }) => {
      useExportRun.getState().run!.cancel();
      signal!.throwIfAborted();
      throw new Error("not reached");
    });
    expect(await runExport(await order())).toBeNull();
    expect(vault.saved).toEqual([]);
    expect(toasts()).toEqual([]);
  });

  it("tells the dialog what went wrong, or a notice that stays when it is closed", async () => {
    write.mockRejectedValue(new Error("The disk is full"));
    expect(await runExport(await order())).toBe("The disk is full");
    expect(toasts()).toEqual([]);
    const running = runExport(await order());
    goOnInNotice();
    expect(await running).toBeNull();
    expect(toasts()).toMatchObject([{ text: "Could not export Plan", failed: true, details: "The disk is full", action: { label: "Try again" } }]);
  });

  it("counts only what there is more than one of", () => {
    expect(howFar({ doing: "Reading the page", done: 0, total: 1 })).toBe("Reading the page");
    expect(howFar({ doing: "Reading the pages", done: 12, total: 12 })).toBe("Reading the pages, 12 of 12");
  });
});
