// A column's own menu: what the board shows and by what it is grouped and
// coloured. The bar over a tag's database has the same; a board that stands
// without one (a project's tasks) keeps them here.

import type { TagSchema, TagView } from "../../../../lib/vault/types";
import type { MenuEntry } from "../../../../shell/menu-types";
import { colorDef, hidesEmpty, selectsOf, withColorBy, withGroupBy, withHideEmpty } from "./settings";

export function columnMenu(view: TagView, schema: TagSchema | null, groupKey: string, change: (next: TagView) => void): MenuEntry[] {
  const selects = selectsOf(schema);
  const color = colorDef(view, schema)?.key ?? null;
  const hiding = hidesEmpty(view);
  return [
    { label: "Hide empty columns", checked: hiding, onSelect: () => change(withHideEmpty(view, !hiding)) },
    "divider",
    { label: "Group by", submenu: selects.map(({ key }) => ({ label: key, checked: key === groupKey, onSelect: () => change(withGroupBy(view, key)) })) },
    { label: "Colour by", submenu: [null, ...selects.map((p) => p.key)].map((key) => ({ label: key ?? "None", id: key ?? "", checked: key === color, onSelect: () => change(withColorBy(view, key)) })) },
  ];
}
