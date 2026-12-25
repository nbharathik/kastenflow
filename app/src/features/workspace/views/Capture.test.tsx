import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { isAddress } from "../../../lib/address";
import type { ClipOutcome } from "../../../lib/vault/collection-types";
import { MemoryVault } from "../preview/memory-vault";
import { useWorkspace } from "../store";
import { undoLast } from "../undo";
import { Capture } from "./Capture";
import { clipOrKeep } from "./clip";

/** The preview vault as the desktop app, clipping pages it is given. */
class ClippingVault extends MemoryVault {
  pages = new Map<string, string>();

  override async clipPage(url: string, again = false): Promise<ClipOutcome> {
    const title = this.pages.get(url);
    if (!title) throw new Error(`${url} answered 404 Not Found`);
    const [first] = await this.capturedFrom(url);
    if (first && !again) return { kind: "existing", existing: [{ path: first.path, title: first.title, captured: "2026-09-01" }] };
    const { meta, hash } = await this.create({ kind: "card", title, date: "2026-09-25", props: { url } });
    return { kind: "saved", note: await this.saveBody(meta.path, "Words.\n\n![A chart](https://example.com/a.png)\n", hash).then(() => this.read(meta.path)) };
  }
}

let vault: ClippingVault;

async function open(desktop = true) {
  vault = new ClippingVault({});
  if (desktop) Object.defineProperty(vault, "kind", { value: "vault" });
  useWorkspace.setState({ toasts: [] });
  await useWorkspace.getState().connect({ client: vault });
  render(<Capture />);
  return screen.getByRole("textbox", { name: "Quick note" });
}

const titles = () => useWorkspace.getState().notes.map((n) => n.title);
const lastToast = () => useWorkspace.getState().toasts.at(-1)?.text;

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe("quick capture", () => {
  it("tells web addresses from thoughts", () => {
    expect(isAddress("https://example.com/a?b=1")).toBe(true);
    expect(isAddress(" www.example.org/guide ")).toBe(true);
    expect(isAddress("notes.md")).toBe(false);
    expect(isAddress("see https://example.com later")).toBe(false);
    expect(isAddress("Call Ada")).toBe(false);
  });

  it("clips a pasted page in the desktop app", async () => {
    const input = await open();
    vault.pages.set("https://example.com/slip-box", "Slip-box basics");
    fireEvent.change(input, { target: { value: "https://example.com/slip-box" } });
    const button = screen.getByRole("button", { name: "Clip the page" });
    fireEvent.click(button);
    await waitFor(() => expect(titles()).toContain("Slip-box basics"));
    await waitFor(() => expect(lastToast()).toBe("Clipped “Slip-box basics” to the Inbox"));
    await waitFor(() => expect((input as HTMLInputElement).value).toBe(""));
  });

  it("takes a clipped page back, also once its pictures have come, but not with words written in it", async () => {
    await open();
    const address = "https://example.com/slip-box";
    vault.pages.set(address, "Slip-box basics");
    for (const [words, stays] of [["Words.", false], ["Words, and mine.", true]] as const) {
      const kept = (await clipOrKeep(address))!;
      const now = await vault.read(kept.path);
      await vault.saveBody(kept.path, `${words}\n\n![A chart](../assets/a.png)\n`, now.hash);
      await undoLast();
      expect((await vault.list()).some((n) => n.path === kept.path)).toBe(stays);
    }
  });

  it("saves a page a second time only when that is pressed", async () => {
    await open();
    const address = "https://example.com/slip-box";
    vault.pages.set(address, "Slip-box basics");
    await clipOrKeep(address);
    await clipOrKeep(address);
    expect(titles()).toHaveLength(1);
    const { text, action, open: opens } = useWorkspace.getState().toasts.at(-1)!;
    expect(text).toBe("Already saved on 2026-09-01: “Slip-box basics”");
    expect(opens).toBeDefined();
    expect(action!.label).toBe("Save another snapshot");
    await action!.run();
    expect(titles()).toHaveLength(2);
  });

  it("keeps the link when the page will not come", async () => {
    const input = await open();
    fireEvent.change(input, { target: { value: "https://example.com/gone" } });
    fireEvent.submit(input.closest("form")!);
    await waitFor(() => expect(titles()).toContain("https://example.com/gone"));
    await waitFor(() => expect(lastToast()).toBe("Kept the link: the page could not be clipped (https://example.com/gone answered 404 Not Found)"));
  });

  it("keeps a thought as it always did, and offers no clipping in the preview", async () => {
    const input = await open(false);
    fireEvent.change(input, { target: { value: "https://example.com/a" } });
    expect(screen.queryByRole("button", { name: "Clip the page" })).toBeNull();
    fireEvent.change(input, { target: { value: "Call Ada" } });
    fireEvent.submit(input.closest("form")!);
    await waitFor(() => expect(titles()).toContain("Call Ada"));
    await waitFor(() => expect(lastToast()).toBe("Kept “Call Ada” in the Inbox"));
    await waitFor(() => expect((input as HTMLTextAreaElement).value).toBe(""));
  });

  it("keeps the thought in the box when it could not be saved", async () => {
    const input = await open(false);
    vi.spyOn(vault, "capture").mockRejectedValueOnce(new Error("The vault is read-only"));
    fireEvent.change(input, { target: { value: "Call Ada\nAbout the kiln" } });
    fireEvent.submit(input.closest("form")!);
    await waitFor(() => expect(lastToast()).toBe("The vault is read-only"));
    expect((input as HTMLTextAreaElement).value).toBe("Call Ada\nAbout the kiln");
    vi.restoreAllMocks();
  });
});
