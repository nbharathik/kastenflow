// A page whose file an old program wrote in another encoding: it opens as any
// other, and the first change, which writes the file as UTF-8, says so once.

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import type { NoteFile } from "../../../lib/vault/types";
import { MemoryVault } from "../preview/memory-vault";
import { useWorkspace } from "../store";
import { useNoteSession } from "./use-note-session";

const OLD = "library/old.md";

/** Says that the page is in Windows-1252 until it is written. */
class OldVault extends MemoryVault {
  private written = false;

  override async read(path: string): Promise<NoteFile> {
    const file = await super.read(path);
    return this.written ? file : { ...file, encoding: "Windows-1252" };
  }

  override async saveBody(...args: Parameters<MemoryVault["saveBody"]>) {
    this.written = true;
    return super.saveBody(...args);
  }
}

afterEach(cleanup);

it("says once that the file is saved as UTF-8 now, and nothing before it is changed", async () => {
  useWorkspace.setState({ toasts: [] });
  const said = () => useWorkspace.getState().toasts.map((t) => t.text);
  const vault = new OldVault({ [OLD]: "---\ntitle: Old\n---\nCafé\n" });
  const { result } = renderHook(() => useNoteSession(vault, OLD));
  await waitFor(() => expect(result.current.loaded?.body).toBe("Café\n"));
  expect(said()).toEqual([]);
  for (const words of ["Café au lait\n", "Café crème\n"]) {
    result.current.session.current!.editBody(words);
    await act(async () => void (await result.current.session.current!.flush()));
  }
  expect(said()).toHaveLength(1);
  expect(said()[0]).toContain("was in Windows-1252 and is saved as UTF-8 now");
});
