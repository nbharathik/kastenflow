import "./settings.css";
import "./settings-rows.css";

import { useEffect, useRef } from "react";

import { scrollToTop } from "../../../../lib/scroll-column";
import { IconButton } from "../../../../ui/Button";
import { focusIsLost, giveFocus } from "../../../../ui/place";
import type { GroupId } from "./index";
import { LeaveForm } from "./LeaveForm";
import { useDrafts } from "./leaving";
import { SettingsNav } from "./SettingsNav";
import { GroupPage, Results, resultsId } from "./SettingsPage";
import { useNarrow } from "./useNarrow";
import { useSettings } from "./useSettings";

/** What the Settings window holds: the groups and a search on the left, one group at a time (or what a search found) on the
 * right. `/` and Ctrl+F go to the search, and Escape empties it. A narrow window shows the list first, then the group. */
export function Settings({ onClose }: { onClose(): void }) {
  const state = useSettings();
  const root = useRef<HTMLDivElement>(null);
  const narrow = useNarrow();
  const { found, listed, main, setQuery, focusSearch } = state;
  // A half-filled form waits behind the results, as it was left.
  const held = useDrafts((s) => s.count > s.found);

  const latest = useRef(state);
  latest.current = state;
  // Listened for once, before the dialog around it listens: an Escape taken here is not its Escape.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const panel = root.current?.closest('[role="dialog"]') ?? root.current;
      // A dialog opened from here keeps its own keys. When what had the focus is gone, the window has it by now (ui/Modal.tsx).
      const target = event.target === document.body ? document.activeElement : event.target;
      if (event.defaultPrevented || !(target instanceof HTMLElement) || !panel?.contains(target)) return;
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
    if (!found) return state.pick(group);
    const results = document.getElementById(resultsId(group));
    if (results && main.current) scrollToTop(results, main.current, main.current.querySelector(".kasten-set-head")?.clientHeight ?? 0);
  };
  const list = narrow && listed && !found;
  const clear = () => {
    setQuery("");
    focusSearch();
  };

  // In a narrow window the list and the group take turns, and what was pressed goes: the way back has the focus, or the group in the list.
  const wasListed = useRef(list);
  useEffect(() => {
    if (wasListed.current === list) return;
    wasListed.current = list;
    if (!narrow) return;
    // After a question that was answered on the way has given the focus back.
    const timer = setTimeout(() => {
      const now = document.activeElement;
      if (!focusIsLost() && now !== root.current?.closest('[role="dialog"]') && !(list && main.current?.contains(now))) return;
      giveFocus(root.current?.querySelector<HTMLElement>(list ? '[data-nav][tabindex="0"]' : ".kasten-set-back"));
    });
    return () => clearTimeout(timer);
  }, [list, narrow, main]);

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
        {found && <Results flash={state.flash} open={state.open} found={found} query={state.query} words={state.words} onClear={clear} />}
        {(!found || held) && (
          <div hidden={found !== null}>
            <GroupPage key={state.group} flash={state.flash} open={state.open} group={state.group} onBack={narrow ? state.list : undefined} />
          </div>
        )}
      </div>
      <IconButton icon="close" label="Close settings" title="Close" className="kasten-set-close" onClick={onClose} />
      <LeaveForm />
    </div>
  );
}
