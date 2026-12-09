import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { runCommand } from "../commands/index.ts";
import { slideCommands } from "../commands/slides.ts";
import { rows, setup } from "./list-support.tsx";
import { idsOf } from "./test-support.ts";

afterEach(cleanup);

describe("archived slides", () => {
  it("shows no archive section while nothing is archived", async () => {
    await setup({ slides: 4 });
    expect(screen.queryByRole("button", { name: /Archived/ })).toBeNull();
  });

  it("takes an archived slide out of the list and keeps it in a folded 'Archived (n)' section", async () => {
    const { session } = await setup({ slides: 4 });
    const ids = idsOf(session);
    act(() => session.slides.archive([ids[2]!]));
    expect(rows()).toHaveLength(3);
    expect(idsOf(session)).toEqual([ids[0], ids[1], ids[3]]);
    const head = screen.getByRole("button", { name: "Archived (1)" });
    expect(head.getAttribute("aria-expanded")).toBe("false");
    // Folded: no thumbnail and no restore button until it is opened.
    expect(document.querySelector(".ks-fs-archived")).toBeNull();
    fireEvent.click(head);
    expect(head.getAttribute("aria-expanded")).toBe("true");
    expect(document.querySelectorAll(".ks-fs-archived")).toHaveLength(1);
    expect(session.deck.archive?.[0]?.slide.id).toBe(ids[2]);
  });

  it("restores a slide to where it stood, or to the end, as one step of undo", async () => {
    const { session } = await setup({ slides: 4 });
    const ids = idsOf(session);
    act(() => session.slides.archive([ids[1]!, ids[2]!]));
    expect(screen.getByRole("button", { name: "Archived (2)" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Archived (2)" }));
    const [first] = screen.getAllByRole("button", { name: /^Restore$/ });
    fireEvent.click(first!);
    expect(idsOf(session)).toEqual([ids[0], ids[1], ids[3]]);
    fireEvent.click(screen.getByRole("button", { name: "Restore at end" }));
    expect(idsOf(session)).toEqual([ids[0], ids[1], ids[3], ids[2]]);
    expect(screen.queryByRole("button", { name: /Archived/ })).toBeNull();
    act(() => session.undo());
    expect(screen.getByRole("button", { name: "Archived (1)" })).toBeTruthy();
  });

  it("archives the slides picked from the Archive slide command and keeps one slide in the flow", async () => {
    const { session, ui } = await setup({ slides: 3 });
    const ids = idsOf(session);
    fireEvent.click(rows()[1]!);
    await act(async () => runCommand("slide.archive", { session, ui }));
    expect(idsOf(session)).toEqual([ids[0], ids[2]]);
    // Everything picked would leave nothing in the flow: the command is off.
    const command = slideCommands.find((c) => c.id === "slide.archive")!;
    const everything = { ...session.state, slideSelection: idsOf(session) };
    expect(command.enabled?.(everything, ui.state, session.host)).toBe(false);
    expect(command.enabled?.({ ...everything, slideSelection: [ids[0]!] }, ui.state, session.host)).toBe(true);
  });

  it("is saved with the deck and kept through a reload of the file", async () => {
    const { session, host } = await setup({ slides: 3, saveDelay: 5 });
    const ids = idsOf(session);
    act(() => session.slides.archive([ids[1]!]));
    await act(async () => {
      await session.flush();
    });
    const saved = JSON.parse(host.saves.at(-1)!) as { slides: { id: string }[]; archive: { slide: { id: string }; after: string }[] };
    expect(saved.slides.map((s) => s.id)).toEqual([ids[0], ids[2]]);
    expect(saved.archive.map((a) => [a.slide.id, a.after])).toEqual([[ids[1], ids[0]]]);
  });
});
