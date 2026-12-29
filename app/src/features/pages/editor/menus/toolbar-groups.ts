// The bar over picked words as plain lists: groups of buttons, which other
// parts of the app (highlights, plugins) add to.

import type { Ctx } from "@milkdown/kit/ctx";

export interface ToolbarItem {
  key: string;
  /** An SVG, drawn in the text's colour. */
  icon: string;
  label: string;
  /** Its key as shown in the tooltip, such as "Ctrl+B". */
  shortcut?: string;
  /** Turns something on and off, which a screen reader then says. */
  toggles?: boolean;
  /** Opens a menu. */
  menu?: boolean;
  /** Whether the picked words have it already. */
  active(ctx: Ctx): boolean;
  onRun(ctx: Ctx): void;
}

export interface ToolbarGroup {
  key: string;
  label: string;
  items: ToolbarItem[];
}

export interface GroupHandle {
  group: ToolbarGroup;
  addItem(key: string, item: Omit<ToolbarItem, "key">): GroupHandle;
}

function handleOf(group: ToolbarGroup): GroupHandle {
  const handle: GroupHandle = {
    group,
    addItem(key, item) {
      group.items.push({ key, ...item });
      return handle;
    },
  };
  return handle;
}

export class ToolbarBuilder {
  private readonly groups: ToolbarGroup[] = [];

  addGroup(key: string, label: string): GroupHandle {
    const group: ToolbarGroup = { key, label, items: [] };
    this.groups.push(group);
    return handleOf(group);
  }

  getGroup(key: string): GroupHandle {
    const group = this.groups.find((one) => one.key === key);
    if (!group) throw new Error(`The toolbar has no group "${key}"`);
    return handleOf(group);
  }

  /** The builder's own list, in order. */
  build(): ToolbarGroup[] {
    return this.groups;
  }
}
