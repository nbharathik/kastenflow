// A page whose file an old program wrote in another encoding: it opens as any
// other, and the first change, which writes the file as UTF-8, says so once.

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import type { NoteFile } from "../../../lib/vault/types";
import { MemoryVault } from "../preview/memory-vault";
import { useHealth } from "../../health/health-store";
import { useVaultStatus } from "../status";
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

it("says that the file as it was is in the history only when a history has it", async () => {
  const last = async (status: object | null, activity: object | null) => {
    useWorkspace.setState({ toasts: [] });
    useVaultStatus.setState({ status: status as never });
    useHealth.setState({ activity: activity as never });
    const vault = new OldVault({ [OLD]: "---\ntitle: Old\n---\nCafé\n" });
    const { result, unmount } = renderHook(() => useNoteSession(vault, OLD));
    await waitFor(() => expect(result.current.loaded?.body).toBe("Café\n"));
    result.current.session.current!.editBody("Café au lait\n");
    await act(async () => void (await result.current.session.current!.flush()));
    unmount();
    return useWorkspace.getState().toasts.at(-1)!.text;
  };
  const kept = "The file as it was is in the history";
  const fine = { backup: { leftOut: [] } };
  expect(await last({ history: true }, fine)).toContain(kept);
  expect(await last({ history: false }, fine)).not.toContain(kept);
  expect(await last(null, null)).not.toContain(kept);
  expect(await last({ history: true }, { ...fine, historyTrouble: { what: "it is damaged", off: true } })).not.toContain(kept);
  expect(await last({ history: true }, { backup: { leftOut: [{ path: OLD, why: "it is too big" }] } })).not.toContain(kept);
});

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
