import { expect, it, vi } from "vitest";

import type { NoteFile, VaultClient } from "../../lib/vault/types";
import { registerWriter } from "./page/open-page";
import { withSaves } from "./with-saves";

const note = (path: string) => ({ meta: { path }, text: "", hash: "h" }) as unknown as NoteFile;

it("a save asked for while its page is being moved goes to where the page went", async () => {
  let arrive: (answer: unknown) => void = () => {};
  const move = vi.fn(() => new Promise((done) => (arrive = done)));
  const saveBody = vi.fn(async () => ({ status: "saved" }));
  const client = withSaves({ move, saveBody } as unknown as VaultClient);

  const moved = client.move("library/plan.md", "trip");
  await vi.waitFor(() => expect(move).toHaveBeenCalled());
  const saved = client.saveBody("library/plan.md", "Words", "h");
  await new Promise((done) => setTimeout(done, 0));
  // Sent now, it would make the page again in the place it is leaving.
  expect(saveBody).not.toHaveBeenCalled();

  arrive({ ...note("projects/trip/plan.md"), moves: [], relinked: [] });
  await Promise.all([moved, saved]);
  expect(saveBody).toHaveBeenCalledExactlyOnceWith("projects/trip/plan.md", "Words", "h");
});

it("a page whose words cannot be saved is not moved, and another is", async () => {
  const move = vi.fn(async (path: string) => ({ ...note(path), moves: [], relinked: [] }));
  const client = withSaves({ move } as unknown as VaultClient);
  let unsaved = true;
  const forget = registerWriter({ file: () => ({ path: "library/plan.md", title: "Plan" }), flush: async () => {}, unsaved: () => unsaved });
  try {
    await expect(client.move("library/plan.md", "trip")).rejects.toThrow("“Plan” could not be saved");
    expect(move).not.toHaveBeenCalled();
    await client.move("library/atlas.md", "trip");
    expect(move).toHaveBeenCalledTimes(1);
  } finally {
    unsaved = false;
    forget();
  }
});
