// The Settings window: a large dialog over the dimmed app, which stays as it
// was behind it. It closes with Escape, the ✕, a press outside, or when
// something in it opens a page. The window with its search is there at once;
// the settings themselves are loaded when it first opens, and what was typed
// by then is searched for.

import "./settings-window.css";

import { useEffect, useState, type ComponentType } from "react";

import { IconButton } from "../../../../ui/Button";
import { Modal } from "../../../../ui/Modal";
import { SearchField } from "../../../../ui/SearchField";
import { ViewBoundary } from "../../../../ui/ViewBoundary";
import { Wait } from "../../../../ui/Wait";
import { useWorkspace } from "../../store";
import { currentTab } from "../../tabs";
import { closeSettings, useSettingsJump } from "./jump";
import { leave, useDrafts } from "./leaving";
import { useNarrow } from "./useNarrow";

/** What the window holds, once it was fetched. */
let Loaded: ComponentType<{ onClose(): void }> | null = null;

/** Fetches it: when the window first opens, or before that in idle time (shell/lazy-views.tsx). */
export const loadSettings = (): Promise<void> => import("./Settings").then((m) => void (Loaded = m.Settings));

/** A number typed a moment ago is saved as its box is left, which closing the window does too. */
function close(): void {
  leave(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    closeSettings();
  });
}

/** The two panes while the settings load: the search takes what is typed, so none of it goes to the page behind. */
function Opening() {
  const typed = useSettingsJump((s) => s.typed);
  const narrow = useNarrow();
  return (
    <div className={`kasten-settings${narrow ? " is-narrow" : ""}`}>
      <div className="kasten-set-nav">
        <div className="kasten-set-search">
          <SearchField value={typed} onChange={(text) => useSettingsJump.setState({ typed: text })} placeholder="Search settings" input={{ autoFocus: true, spellCheck: false, autoComplete: "off" }} />
        </div>
      </div>
      <div className="kasten-set-main">
        <Wait label="Opening the settings" className="kasten-set-wait" />
      </div>
      <IconButton icon="close" label="Close settings" title="Close" className="kasten-set-close" onClick={close} />
    </div>
  );
}

/** The settings, in the same frame as the window when they were fetched before; a `lazy` part would show the empty panes first. */
function Contents() {
  const [Settings, setSettings] = useState(() => Loaded);
  const [failed, setFailed] = useState<{ why: unknown } | null>(null);
  useEffect(() => {
    if (!Settings) loadSettings().then(() => setSettings(() => Loaded), (why: unknown) => setFailed({ why }));
  }, [Settings]);
  if (failed) throw failed.why;
  return Settings ? <Settings onClose={close} /> : <Opening />;
}

export function SettingsWindow() {
  // A page opened from here (or from a notice) is meant to be seen. A page that only moved is not one that was opened.
  useEffect(() => {
    return useWorkspace.subscribe(({ layout }, before) => {
      if (layout === before.layout) return;
      const [now, was] = [currentTab(layout), currentTab(before.layout)];
      if ((now.id !== was.id || now.back.length > was.back.length) && useDrafts.getState().count === 0) closeSettings();
    });
  }, []);
  return (
    <Modal label="Settings" onClose={close} className="kasten-set-window">
      <ViewBoundary place="settings" reset={{ label: "Close settings", run: closeSettings }}>
        <Contents />
      </ViewBoundary>
    </Modal>
  );
}
