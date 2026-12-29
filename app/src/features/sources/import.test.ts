import { beforeEach, describe, expect, it, vi } from "vitest";

import { MAX_PDF_BYTES } from "../../lib/vault/assets";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { importPdfs } from "./import";

beforeEach(() => {
  useWorkspace.setState({ client: new MemoryVault({}), toasts: [] });
});

describe("importing PDFs", () => {
  it("refuses a PDF over the limit without reading it", async () => {
    const file = new File(["%PDF-1.7"], "Huge scan.pdf", { type: "application/pdf" });
    Object.defineProperty(file, "size", { value: MAX_PDF_BYTES + 1 });
    const read = vi.spyOn(file, "arrayBuffer");
    expect(await importPdfs([file])).toEqual([]);
    expect(read).not.toHaveBeenCalled();
    expect(useWorkspace.getState().toasts.map((t) => t.text)).toEqual(["“Huge scan.pdf” was not imported: it is over 100 MB"]);
  });

  it("knows a PDF brought in again, also when it was renamed here", async () => {
    const { client } = useWorkspace.getState();
    const file = () => new File(["%PDF-1.7 a"], "1706.03762.pdf", { type: "application/pdf" });
    const [path] = await importPdfs([file()]);
    const { path: renamed } = await client!.renameSource(path!, "Attention");
    useWorkspace.setState({ toasts: [] });
    expect(await importPdfs([file()])).toEqual([renamed]);
    expect(await client!.sources()).toHaveLength(1);
    expect(useWorkspace.getState().toasts.map((t) => t.text)).toEqual(["You have this PDF already"]);
  });

  it("names every file it could not take in one notice", async () => {
    await importPdfs([new File(["hello"], "fake.pdf"), new File(["x"], "notes.txt")]);
    expect(useWorkspace.getState().toasts).toMatchObject([{ text: "2 files were not imported", details: "“fake.pdf” was not imported: it is not a PDF\n“notes.txt” was not imported: it is not a PDF" }]);
  });
});
