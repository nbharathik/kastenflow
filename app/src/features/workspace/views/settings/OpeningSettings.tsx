// Settings → Pages: where links and sub-pages open, and what "to the right"
// does; and, for Advanced, how many recent tabs stay ready.

import { KEEP_DEFAULT, KEEP_MAX } from "../../../../shell/keep-alive";
import { isProjectPlace, PROJECT_PLACE_LABEL, PROJECT_PLACES } from "../../../projects/panel/where";
import { isOpens, OPENS, OPENS_LABEL } from "../../opens";
import { usePrefs } from "../../prefs";
import { Row, resetOf, Segmented } from "./parts";

const RIGHT = [
  { id: "replace", label: "Replaces the tab" },
  { id: "add", label: "Adds a tab" },
] as const;

/** Rows for the Pages group. */
export function OpeningRows() {
  const prefs = usePrefs();
  return (
    <>
      <Row id="pages.links" {...resetOf(prefs.pageLinksOpen, "here", (pageLinksOpen) => prefs.set({ pageLinksOpen }))}>
        <select
          aria-label="Open links and sub-pages in"
          value={prefs.pageLinksOpen}
          onChange={(event) => isOpens(event.target.value) && prefs.set({ pageLinksOpen: event.target.value })}
          className="ui-field kasten-set-select"
        >
          {OPENS.map((value) => (
            <option key={value} value={value}>
              {OPENS_LABEL[value]}
            </option>
          ))}
        </select>
      </Row>
      <Row id="pages.project" {...resetOf(prefs.projectOverview, "panel", (projectOverview) => prefs.set({ projectOverview }))}>
        <select
          aria-label="Show the project overview in"
          value={prefs.projectOverview}
          onChange={(event) => isProjectPlace(event.target.value) && prefs.set({ projectOverview: event.target.value })}
          className="ui-field kasten-set-select"
        >
          {PROJECT_PLACES.map((value) => (
            <option key={value} value={value}>
              {PROJECT_PLACE_LABEL[value]}
            </option>
          ))}
        </select>
      </Row>
      <Row id="pages.right" {...resetOf(prefs.rightReplaces, false, (rightReplaces) => prefs.set({ rightReplaces }))}>
        <Segmented label="Open to the right" value={prefs.rightReplaces ? "replace" : "add"} options={[...RIGHT]} onChange={(value) => prefs.set({ rightReplaces: value === "replace" })} />
      </Row>
    </>
  );
}

/** How many recent tabs stay ready. */
export function KeepTabsRow() {
  const prefs = usePrefs();
  return (
    <Row id="pages.keepTabs" {...resetOf(prefs.keepTabs, KEEP_DEFAULT, (keepTabs) => prefs.set({ keepTabs }))}>
      <select aria-label="Keep recent tabs ready" value={prefs.keepTabs} onChange={(event) => prefs.set({ keepTabs: Number(event.target.value) })} className="ui-field kasten-set-select">
        {Array.from({ length: KEEP_MAX + 1 }, (_, n) => (
          <option key={n} value={n}>
            {n === 0 ? "Off" : n}
          </option>
        ))}
      </select>
    </Row>
  );
}
