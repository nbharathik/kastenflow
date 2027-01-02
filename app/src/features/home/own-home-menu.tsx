// What the page menu has about Home: to put this page in its place, and, on
// the page that is Home, to go back to the usual one and to have an AI design
// it. What a row does loads when it is chosen.

import type { NoteMeta } from "../../lib/vault/types";
import type { MenuItem } from "../../shell/menu-types";
import { Icon } from "../../ui/Icon";
import { isHomePath } from "../workspace/home-page";
import { useWorkspace } from "../workspace/store";

const own = () => import("./own-home");

export const editHome = (): void => void own().then((m) => m.editHome());
export const designHome = (): void => void import("./design-home").then((m) => m.designHome());

export const isHome = (note: NoteMeta): boolean => isHomePath(useWorkspace.getState().notes, note.path);

/** Puts `note` in the place of Home; on the page that is Home, goes back to the usual one. */
export const switchHome = (note: NoteMeta): void => void own().then((m): Promise<unknown> => (isHome(note) ? m.usualHome() : m.putHome(note)));

/** "Use as Home", or the way back. Any page can be Home, a smart one too; not a project's page, a card or a day. */
export const homeRow = (note: NoteMeta): MenuItem[] =>
  note.kind === "page" ? [{ label: isHome(note) ? "Back to the usual Home" : "Use as Home", icon: <Icon name="home" className="size-4" />, onSelect: () => switchHome(note) }] : [];

export const designRow = (note: NoteMeta): MenuItem[] => (isHome(note) ? [{ label: "Ask AI to design Home", icon: <Icon name="sparkle" className="size-4" />, onSelect: designHome }] : []);
