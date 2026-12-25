import "./settings.css";
import "./settings-rows.css";

import { useEffect, useRef } from "react";

import { IconButton } from "../../../../ui/Button";
import { leave } from "./drafts";
import type { GroupId } from "./index";
import { SettingsNav } from "./SettingsNav";
import { GroupPage, Results, resultsId } from "./SettingsPage";
import { useNarrow } from "./useNarrow";
import { useSettings } from "./useSettings";
import { scrollToTop } from "../../../../lib/scroll-column";

/** What the Settings window holds: the groups and a search on the left, one group at a time (or what a search found) on the
 * right. `/` and Ctrl+F go to the search, and Escape empties it. A narrow window shows the list first, then the group. */
export function Settings({ onClose }: { onClose(): void }) {
  const state = useSettings();
  const root = useRef<HTMLDivElement>(null);
  const narrow = useNarrow();
  const { found, listed, main, setQuery } = state;

  const latest = useRef(state);
  latest.current = state;
  // Listened for once, before the dialog around it listens: an Escape taken here is not its Escape.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      const panel = root.current?.closest('[role="dialog"]') ?? root.current;
      // A dialog opened from here keeps its own keys.
      if (event.defaultPrevented || !panel?.contains(target)) return;
      const typing = target.matches("input:not([type='checkbox'], [type='radio']), textarea, select, [contenteditable='true']");
      const plain = !event.ctrlKey && !event.metaKey && !event.altKey;
      const find = (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "f";
      if (find || (event.key === "/" && plain && !typing)) {
        event.preventDefault();
        latest.current.focusSearch();
      } else if (event.key === "Escape" && latest.current.query) {
        event.preventDefault();
        latest.current.setQuery("");
        latest.current.focusSearch();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  // While searching, a group in the list goes to its results; otherwise it opens.
  const pick = (group: GroupId) => {
    if (!found) return leave(() => state.pick(group));
    const results = document.getElementById(resultsId(group));
    if (results && main.current) scrollToTop(results, main.current, main.current.querySelector(".kasten-set-head")?.clientHeight ?? 0);
  };
  const open = (id: string) => leave(() => state.open(id));
  const list = narrow && listed && !found;

  return (
    <div ref={root} className={`kasten-settings${narrow ? " is-narrow" : ""}`} data-group={found ? "results" : state.group}>
      <SettingsNav
        query={state.query}
        onQuery={setQuery}
        // What was found first, for Enter in the search.
        onEnter={() => (main.current?.querySelector<HTMLElement>(".kasten-set-hit, .kasten-set-name.is-link") ?? null)?.click()}
        found={found}
        current={state.group}
        onPick={pick}
        search={state.search}
        listed={!narrow || list}
      />
      <div ref={state.main} className="kasten-set-main" hidden={list}>
        {found ? (
          <Results flash={state.flash} open={open} found={found} query={state.query} words={state.words} onClear={() => setQuery("")} />
        ) : (
          <GroupPage key={state.group} flash={state.flash} open={open} group={state.group} onBack={narrow ? () => leave(state.list) : undefined} />
        )}
      </div>
      <IconButton icon="close" label="Close settings" title="Close" className="kasten-set-close" onClick={onClose} />
    </div>
  );
}
