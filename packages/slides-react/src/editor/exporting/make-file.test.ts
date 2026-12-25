// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import type { ExportJob } from "../../export/job.ts";
import type { Exported } from "../session/exporting.ts";
import { makeFile } from "./make-file.ts";
import { ExportWatch, type RunningExport } from "./watch.ts";

const made: Exported = { file: { name: "talk.pdf", bytes: new Uint8Array([1]), type: "application/pdf" }, warnings: [] };

function setup() {
  const host = { deliver: vi.fn(async () => {}), notify: vi.fn() };
  const watch = new ExportWatch();
  const seen: (RunningExport | null)[] = [];
  watch.subscribe(() => seen.push(watch.getSnapshot()));
  return { host, watch, seen };
}

/** Something that is made until it is told to end. */
function slow() {
  let end!: () => void;
  let job: ExportJob = {};
  const make = vi.fn((given: ExportJob) => {
    job = given;
    return new Promise<Exported>((resolve) => (end = () => resolve(made)));
  });
  return { make, end: () => end(), job: () => job };
}

describe("making a file", () => {
  it("shows how far it is, cannot be stopped any more once it is being saved, and shows nothing after that", async () => {
    const { host, watch, seen } = setup();
    await makeFile(host, async (job) => (job.progress?.({ doing: "Drawing the slides", done: 1, total: 2 }), made), watch);
    expect(seen.map((now) => now && [now.doing, now.done, now.total, now.cancel !== null])).toEqual([
      ["Preparing the file", 0, 0, true],
      ["Drawing the slides", 1, 2, true],
      ["Saving the file", 0, 0, false],
      null,
    ]);
    expect(host.deliver).toHaveBeenCalledExactlyOnceWith(made.file);
    expect(host.notify).not.toHaveBeenCalled();
  });

  it("ends at once when it is cancelled: no file is handed over, and it says so", async () => {
    const { host, watch, seen } = setup();
    const { make, end, job } = slow();
    const running = makeFile(host, make, watch);
    watch.getSnapshot()?.cancel?.();
    await running;
    expect(job().signal?.aborted).toBe(true);
    expect(watch.getSnapshot()).toBeNull();
    expect(host.notify.mock.calls).toEqual([["The export was cancelled. No file was made."]]);
    // What was still being drawn ends later: it shows nothing and hands nothing over.
    const before = seen.length;
    job().progress?.({ doing: "Drawing the slides", done: 2, total: 2 });
    end();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(seen).toHaveLength(before);
    expect(host.deliver).not.toHaveBeenCalled();
  });

  it("ends with nothing handed over, and nothing said, when the person is asked something first", async () => {
    const { host, watch, seen } = setup();
    await makeFile(host, async () => null, watch);
    expect(seen.map((now) => now?.doing ?? null)).toEqual(["Preparing the file", null]);
    expect(host.deliver).not.toHaveBeenCalled();
    expect(host.notify).not.toHaveBeenCalled();
  });

  it("is done one at a time, and a second one is told so", async () => {
    const { host, watch } = setup();
    const { make, end } = slow();
    const running = makeFile(host, make, watch);
    await makeFile(host, make, watch);
    expect(make).toHaveBeenCalledTimes(1);
    expect(host.notify).toHaveBeenCalledExactlyOnceWith("Another file is still being made. Wait until it is ready, or cancel it in the top bar.");
    end();
    await running;
    await makeFile(host, () => made, watch);
    expect(host.deliver).toHaveBeenCalledTimes(2);
  });

  it("says what a writer could not write exactly in a sentence, and that there is more", async () => {
    const { host, watch } = setup();
    const warnings = ["the picture `assets/a.png` was not found; a grey box is in its place", "a table was left out"].map((message) => ({ slide: null, element: null, message }));
    await makeFile(host, () => ({ ...made, warnings }), watch);
    expect(host.notify).toHaveBeenCalledExactlyOnceWith("talk.pdf: 2 things could not be written exactly. The first: The picture “assets/a.png” was not found; a grey box is in its place.");
  });

  it("says why there is no file, whether making it or saving it failed, and what was not written exactly", async () => {
    const { host, watch } = setup();
    await makeFile(host, () => Promise.reject(new Error("Too large.")), watch);
    host.deliver.mockRejectedValueOnce(new Error("The disk is full."));
    await makeFile(host, () => made, watch);
    await makeFile(host, () => ({ ...made, warnings: [{ slide: null, element: null, message: "A picture was not found." }] }), watch);
    expect(host.notify.mock.calls).toEqual([
      ["The export failed: Too large.", "failed"],
      ["The export failed: The disk is full.", "failed"],
      ["talk.pdf: 1 thing could not be written exactly. A picture was not found."],
    ]);
    expect(watch.getSnapshot()).toBeNull();
  });
});
