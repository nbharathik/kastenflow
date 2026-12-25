// Ways to read and work the sidebar's tree in a test, as a person does: its
// sections and rows by their names, clicks on a row's small buttons, and keys
// on the tree itself, which has the focus while its current row moves.

import { act, fireEvent, screen, within } from "@testing-library/react";

export const tree = () => screen.getByRole("tree", { name: "Pages and projects" });
export const section = (name: string) => within(tree()).getByRole("group", { name });
/** A row by its title, in one section or anywhere. */
export const row = (title: string | RegExp, name?: string) => within(name ? section(name) : tree()).getByRole("treeitem", { name: title });
export const noRow = (title: string | RegExp, name?: string) => within(name ? section(name) : tree()).queryByRole("treeitem", { name: title }) === null;
/** The titles of a section's pages and projects, top to bottom. */
export const titles = (name: string) => [...section(name).querySelectorAll("[data-row-title]")].map((el) => el.textContent);

/** Clicks one of a row's small buttons. */
export const press = (title: string, button: string, name?: string) => act(async () => void fireEvent.click(within(row(title, name)).getByRole("button", { name: button })));
/** Opens a row, unless it is open. */
export async function unfold(title: string, name?: string): Promise<void> {
  if (row(title, name).getAttribute("aria-expanded") === "false") await press(title, `Expand ${title}`, name);
}
/** Picks an item from a row's menu. */
export async function choose(title: string, item: string | RegExp, name?: string): Promise<void> {
  await press(title, `More for ${title}`, name);
  await act(async () => void fireEvent.click(screen.getByRole("menuitem", { name: item })));
}
export const click = (title: string | RegExp, name?: string, how: object = {}) => act(async () => void fireEvent.click(row(title, name), how));

/** A key on the tree. */
export const key = (name: string, how: object = {}) => act(async () => void fireEvent.keyDown(tree(), { key: name, ...how }));
/** The title of the row the keys are on. */
export const current = () => {
  const id = tree().getAttribute("aria-activedescendant");
  return id ? (document.getElementById(id)?.getAttribute("aria-label") ?? null) : null;
};
