// Every shortcut on one sheet: the keys of the view in front first, then the
// ones that work anywhere, then every other place, with a field to search
// them all (features/shortcuts/sheet.ts says what is on it).

import "./overlays.css";

import { useEffect, useMemo, useState } from "react";

import { useShell } from "../../../lib/store";
import { Icon } from "../../../ui/Icon";
import { Modal } from "../../../ui/Modal";
import { SearchField } from "../../../ui/SearchField";
import { searchSheet, sheetGroups, spotOf, type SheetSection } from "../../shortcuts/sheet";
import { useKeys } from "../../shortcuts/store";
import { usePrefs } from "../prefs";
import { useWorkspace } from "../store";
import { openSettingsAt } from "../views/settings/jump";

/** The Slides editor's keys: a big package, so it is asked only from a deck, or once somebody searches all keys. */
export async function deckKeys(): Promise<SheetSection[]> {
  const { shortcutGroups, presentingKeys } = await import("@kasten-slides/react");
  return [
    ...shortcutGroups().map(({ area, rows }) => ({ title: area, rows: rows.map((row) => ({ keys: row.combos.join(" or "), does: row.label })) })),
    { title: "Presenting", rows: presentingKeys().map(({ keys, what }) => ({ keys, does: what })) },
  ];
}

export function ShortcutsHelp() {
  const keymap = useKeys((s) => s.keymap);
  const overrides = useKeys((s) => s.overrides);
  const letters = usePrefs((s) => s.singleKeys);
  const place = useWorkspace((s) => s.place);
  // Read before the sheet takes the focus: the keys of the part in use come first.
  const [focus] = useState(() => document.activeElement);
  const here = useShell((s) => s.shortcutsHere);
  const [query, setQuery] = useState("");
  const [deck, setDeck] = useState<SheetSection[]>([]);
  const wantsDeck = spotOf(place, focus) === "deck" || query.trim() !== "";
  useEffect(() => {
    if (!wantsDeck) return;
    let here = true;
    // Without them the sheet still lists every other key.
    deckKeys().then((found) => here && setDeck(found), () => {});
    return () => {
      here = false;
    };
  }, [wantsDeck]);

  const groups = useMemo(() => sheetGroups(place, { keymap, overrides, letters, deck, focus, here }), [place, keymap, overrides, letters, deck, focus, here]);
  const shown = useMemo(() => searchSheet(groups, query), [groups, query]);
  const close = () => useShell.getState().setShortcuts(false);
  return (
    <Modal plain label="Keyboard shortcuts" onClose={close} className="kasten-shortcuts">
      <div className="kasten-shortcuts-bar">
        <h2>Keyboard shortcuts</h2>
        <SearchField value={query} onChange={setQuery} placeholder="Search all keys" className="kasten-shortcuts-find" input={{ autoFocus: true }} />
        <button
          type="button"
          className="kasten-shortcuts-edit"
          onClick={() => {
            close();
            openSettingsAt({ group: "shortcuts", row: "shortcuts.editor" });
          }}
        >
          Change keys…
        </button>
        <button type="button" aria-label="Close" onClick={close}>
          <Icon name="close" className="size-4" />
        </button>
      </div>
      {/* A list that scrolls is reached with Tab, so the arrows can move it. */}
      <div className="kasten-shortcuts-list" tabIndex={0} role="group" aria-label="Keys">
        {shown.map((group) => (
          <section key={group.spot} aria-label={group.title}>
            <h3 className={group.here ? "is-here" : undefined}>{group.title}</h3>
            <div className="kasten-shortcuts-grid">
              {group.sections.map((section) => (
                <div key={section.title}>
                  <h4>{section.title}</h4>
                  <table aria-label={`${group.title}, ${section.title}`}>
                    <tbody>
                      {section.rows.map((row) => (
                        <tr key={row.keys + row.does}>
                          <td>
                            {row.does}
                            {row.changed && <span className="kasten-shortcuts-changed">Changed</span>}
                          </td>
                          <td>
                            <kbd>{row.keys}</kbd>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
          </section>
        ))}
        {shown.length === 0 && (
          <p role="status" className="kasten-shortcuts-none">
            No key matches “{query.trim()}”.
          </p>
        )}
      </div>
    </Modal>
  );
}
