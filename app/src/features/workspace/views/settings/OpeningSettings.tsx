// Settings → Pages → How pages open: where a plain click takes a page, by the
// place it is clicked in, with one way back to the usual for all of it; and,
// for Advanced, how many recent tabs stay ready.

import { KEEP_DEFAULT, KEEP_MAX } from "../../../../shell/keep-alive";
import { isProjectPlace, PROJECT_PLACE_LABEL, PROJECT_PLACES } from "../../../projects/panel/where";
import { Button } from "../../../../ui/Button";
import { isOpens, OPENS_LABEL, OPENS_OFFERED, type Opens } from "../../opens";
import { usePrefs, type PeekMode } from "../../prefs";
import { useWorkspace } from "../../store";
import { Group, Note, Row, resetOf, Segmented, Switch } from "./parts";

const PEEKS: { id: PeekMode; label: string }[] = [
  { id: "full", label: OPENS_LABEL.here },
  { id: "side", label: OPENS_LABEL["peek-side"] },
  { id: "center", label: OPENS_LABEL["peek-center"] },
];

const RIGHT = [
  { id: "replace", label: "Replaces the tab" },
  { id: "add", label: "Adds a tab" },
] as const;

/** Stands for "no way of its own" in the sidebar's list of ways. */
const AS_LINKS = "links";

/** How pages open in a new installation. */
const USUAL = { pageLinksOpen: "here", peekMode: "full", sidebarOpens: null, projectOverview: "panel", openButton: true, rightReplaces: false, newTabs: false } as const;

type Opening = Pick<ReturnType<typeof usePrefs.getState>, keyof typeof USUAL>;

const KEYS = Object.keys(USUAL) as (keyof Opening)[];
const openingOf = (prefs: Opening): Opening => Object.fromEntries(KEYS.map((key) => [key, prefs[key]])) as unknown as Opening;
const same = (a: Opening, b: Opening) => KEYS.every((key) => a[key] === b[key]);

/** Puts the whole group back to the usual in one change, which its notice takes back. */
function resetOpening(): void {
  const { set } = usePrefs.getState();
  const before = openingOf(usePrefs.getState());
  const put = (to: Opening) => {
    set(to);
    return true;
  };
  put(USUAL);
  useWorkspace.getState().toast("Pages open the usual way again", {
    label: "Undo",
    run: () => put(before),
    fits: () => same(usePrefs.getState(), USUAL),
    again: () => put(USUAL),
    fitsAgain: () => same(usePrefs.getState(), before),
  });
}

/** The ways a page can open, as a list to pick from. The side stack is there only for who has it chosen. */
function OpensSelect({ label, value, asLinks = false, onChange }: { label: string; value: Opens | null; asLinks?: boolean; onChange(value: Opens | null): void }) {
  const ways = value === "stack" ? [...OPENS_OFFERED, value] : OPENS_OFFERED;
  return (
    <select
      aria-label={label}
      value={value ?? AS_LINKS}
      onChange={({ target }) => {
        if (isOpens(target.value)) onChange(target.value);
        else if (asLinks && target.value === AS_LINKS) onChange(null);
      }}
      className="ui-field kasten-set-select"
    >
      {asLinks && <option value={AS_LINKS}>As links do</option>}
      {ways.map((way) => (
        <option key={way} value={way}>
          {OPENS_LABEL[way]}
        </option>
      ))}
    </select>
  );
}

export function OpeningSettings() {
  const prefs = usePrefs();
  const { set } = prefs;
  const reset = same(prefs, USUAL) ? null : (
    <Button size="sm" tone="quiet" title="Put how pages open back to the usual" onClick={resetOpening}>
      Reset
    </Button>
  );
  return (
    <Group title="How pages open" sub action={reset}>
      <Row id="pages.links" {...resetOf(prefs.pageLinksOpen, USUAL.pageLinksOpen, (pageLinksOpen) => set({ pageLinksOpen }))}>
        <OpensSelect label="Links and sub-pages" value={prefs.pageLinksOpen} onChange={(way) => way && set({ pageLinksOpen: way })} />
      </Row>
      <Row id="pages.peek" {...resetOf(prefs.peekMode, USUAL.peekMode, (peekMode) => set({ peekMode }))}>
        <Segmented label="Pages in views" value={prefs.peekMode} options={PEEKS} onChange={(peekMode) => set({ peekMode })} />
      </Row>
      <Row id="pages.sidebar" {...resetOf(prefs.sidebarOpens ?? AS_LINKS, AS_LINKS, () => set({ sidebarOpens: USUAL.sidebarOpens }))}>
        <OpensSelect label="Pages in the sidebar" value={prefs.sidebarOpens} asLinks onChange={(sidebarOpens) => set({ sidebarOpens })} />
      </Row>
      <Row id="pages.project" {...resetOf(prefs.projectOverview, USUAL.projectOverview, (projectOverview) => set({ projectOverview }))}>
        <select
          aria-label="Project overview"
          value={prefs.projectOverview}
          onChange={({ target }) => isProjectPlace(target.value) && set({ projectOverview: target.value })}
          className="ui-field kasten-set-select"
        >
          {PROJECT_PLACES.map((value) => (
            <option key={value} value={value}>
              {PROJECT_PLACE_LABEL[value]}
            </option>
          ))}
        </select>
      </Row>
      <Switch id="pages.openButton" usual={USUAL.openButton} checked={prefs.openButton} onChange={(openButton) => set({ openButton })} />
      <Row id="pages.right" {...resetOf(prefs.rightReplaces, USUAL.rightReplaces, (rightReplaces) => set({ rightReplaces }))}>
        <Segmented label="Open to the right" value={prefs.rightReplaces ? "replace" : "add"} options={[...RIGHT]} onChange={(value) => set({ rightReplaces: value === "replace" })} />
      </Row>
      <Switch id="pages.newTabs" usual={USUAL.newTabs} checked={prefs.newTabs} onChange={(newTabs) => set({ newTabs })} />
      <Note>A page or project can choose for itself: “Always open in” in its ••• menu.</Note>
    </Group>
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
