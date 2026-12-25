// Settings → Templates chooses the template new journal days start from,
// kept in the vault's config; the preview makes days from it as the core does.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { MemoryVault } from "../../preview/memory-vault";
import { useWorkspace } from "../../store";
import { TemplateSettings } from "./TemplateSettings";

let vault: MemoryVault;

beforeEach(async () => {
  localStorage.clear();
  vault = new MemoryVault({
    "templates/journal.md": '---\ntitle: "{{date}}"\ntype: journal\n---\n## Today\n',
    "templates/my-own-week.md": '---\ntitle: "{{title}}"\n---\n## Week\n',
    "templates/daily-planner.md": '---\ntitle: Daily planner\n---\n## Top three\n',
  });
  await useWorkspace.getState().connect({ client: vault });
});
afterEach(cleanup);

describe("the journal's template", () => {
  it("is chosen in Settings, and new days start from it", async () => {
    render(<TemplateSettings />);
    const pick = (await screen.findByRole("combobox", { name: "Journal days start from" })) as HTMLSelectElement;
    expect(pick.value).toBe("journal");
    expect([...pick.options].map((o) => o.value).sort()).toEqual(["daily-planner", "journal", "my-own-week"]);
    // A template's title is a blank to fill in: it goes by its name in the gallery, or its file's.
    expect([...pick.options].map((o) => o.textContent).sort()).toEqual(["Daily planner", "Journal (the usual)", "My own week"]);
    expect([...pick.options].find((o) => o.value === "journal")!.textContent).toContain("(the usual)");
    await act(async () => fireEvent.change(pick, { target: { value: "daily-planner" } }));
    expect((await vault.getConfig()).journal_template).toBe("daily-planner");
    expect((await vault.journal("2026-10-05")).text).toContain("## Top three");

    await act(async () => fireEvent.change(pick, { target: { value: "journal" } }));
    expect((await vault.getConfig()).journal_template).toBeNull();
    expect((await vault.journal("2026-10-06")).text).toContain("## Today");
  });

  it("is found under the name its file has, and says when it is gone", async () => {
    const text = '---\ntitle: "{{title}}"\n---\n## By hand\n';
    vault = new MemoryVault({ "templates/My Week.md": text });
    await useWorkspace.getState().connect({ client: vault });
    await vault.setConfig({ ...(await vault.getConfig()), journal_template: "My Week" });
    expect((await vault.journal("2026-10-07")).text).toContain("## By hand");

    await vault.setConfig({ ...(await vault.getConfig()), journal_template: "gone" });
    render(<TemplateSettings />);
    const pick = (await screen.findByRole("combobox", { name: "Journal days start from" })) as HTMLSelectElement;
    expect(pick.selectedOptions[0]!.textContent).toBe("Gone (missing)");
    expect(screen.getByText(/is not in this vault any more/)).toBeTruthy();
  });
});
