// A page that could not be opened says so, with what is safe, and one button
// that tries again. Going back to the page that was open shows that page.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { PageEditorProps } from "../../pages/editor/PageEditor";
import { MemoryVault } from "../preview/memory-vault";
import { useWorkspace } from "../store";
import { NotePage } from "./NotePage";

vi.mock("../../pages/editor/PageEditor", () => ({ PageEditor: (props: PageEditorProps) => <div data-testid="page-editor">{props.body}</div> }));

const ONE = "library/one.md";
const TWO = "library/two.md";

/** A vault that cannot read some of its pages for now. */
class BusyVault extends MemoryVault {
  busy = new Set<string>();
  override async read(path: string) {
    if (this.busy.has(path)) throw new Error("The file is in use");
    return super.read(path);
  }
}

let vault: BusyVault;
beforeEach(async () => {
  localStorage.clear();
  vault = new BusyVault({ [ONE]: "---\ntitle: One\n---\nText one\n", [TWO]: "---\ntitle: Two\n---\nText two\n" });
  await useWorkspace.getState().connect({ client: vault });
});
afterEach(cleanup);

it("tries again with one button", async () => {
  vault.busy.add(ONE);
  render(<NotePage client={vault} path={ONE} />);
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain("This page could not be opened");
  expect(alert.textContent).toContain("The file is in use");
  expect(alert.textContent).toContain("Nothing in the vault was changed.");
  vault.busy.clear();
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Try again" })));
  expect(await screen.findByText("Text one")).toBeTruthy();
  expect(screen.queryByText("This page could not be opened")).toBeNull();
});

it("shows the page that was open again when it is gone back to", async () => {
  const view = render(<NotePage client={vault} path={ONE} />);
  await screen.findByText("Text one");
  vault.busy.add(TWO);
  view.rerender(<NotePage client={vault} path={TWO} />);
  await screen.findByText("This page could not be opened");
  view.rerender(<NotePage client={vault} path={ONE} />);
  expect(await screen.findByText("Text one")).toBeTruthy();
  expect(screen.queryByText("This page could not be opened")).toBeNull();
});
