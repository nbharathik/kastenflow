// Shows a project's overview on one of its tabs, from outside it: the sidebar
// does, without the code of the overview and its tables (overview-prefs.ts).

/** Where the overview of the project in `folder` keeps its preferences. */
export const KEY = (folder: string) => `kasten.overview:${folder}`;

/** What an overview that is open hears. */
export const ASKED = "kasten-overview-tab";

/** What is saved, as it is: the overview reads it with care. */
function saved(folder: string): object {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY(folder)) ?? "null");
    return typeof raw === "object" && raw !== null ? raw : {};
  } catch {
    return {};
  }
}

/** Makes the overview of the project in `folder` show `tab`, whether it is open already or opens next. */
export function showOverviewTab(folder: string, tab: string): void {
  try {
    localStorage.setItem(KEY(folder), JSON.stringify({ ...saved(folder), tab }));
  } catch {
    // An overview that is open hears it below.
  }
  window.dispatchEvent(new CustomEvent(ASKED, { detail: { folder, tab } }));
}
