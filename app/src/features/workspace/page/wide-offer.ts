// The first time columns are made on a page of the usual width, a notice
// offers the wide one. Once, taken or
// not: the page menu has the width too.

import { layoutValue, setLayout, shownLayout, usePageLayouts } from "./page-layout";
import type { PageSession } from "./page-session";
import { usePrefs } from "../prefs";
import { useWorkspace } from "../store";

const KEY = "kasten.columns.wide-offered";

export function offerWidePage(session: PageSession): void {
  const width = () => shownLayout(usePageLayouts.getState().of.get(session) ?? {}, usePrefs.getState());
  if (width().width !== "normal") return;
  try {
    if (localStorage.getItem(KEY)) return;
    localStorage.setItem(KEY, "1");
  } catch {
    // Without storage it would come every time: then it does not come.
    return;
  }
  useWorkspace.getState().toast("Columns have more room on a wide page", { label: "Use wide page", run: () => setLayout(session, "width", layoutValue("width", { ...width(), width: "wide" }, usePrefs.getState())) });
}
