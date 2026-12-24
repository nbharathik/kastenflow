import "./overlays.css";

import { useShell } from "../../../lib/store";
import { KEY_SECTIONS, commandLabel, editorKeys } from "../../shortcuts/catalog";
import { formatBinding, isMac } from "../../shortcuts/keymap";
import { useKeys } from "../../shortcuts/store";
import { usePrefs } from "../prefs";
import { openSettingsAt } from "../views/settings/jump";
import { EDITOR_SHORTCUTS } from "./commands";
import { Icon } from "../../../ui/Icon";
import { Modal } from "../../../ui/Modal";

type Section = { title: string; rows: [string, string][] };

/** Clicks that choose where a page opens; not keys, so not configurable. */
const CLICKS: [string, string][] = [
  ["Ctrl+click", "Open a link or page in a new tab"],
  ["Shift+click", "Open it in the side stack"],
  ["Alt+click", "Open it in a split"],
];

/** The keys of a list (ui/useListKeys.ts); the letters can be turned off in Settings. */
const LISTS: [string, string][] = [
  ["↑ ↓", "Move"],
  ["Enter", "Open"],
  ["Space", "Open beside, and close it; in to-dos, tick"],
  ["→ ←", "Open beside, and close it; on a group, open and fold"],
  // Not Cmd on a Mac, whose Cmd+Space is the system's.
  [isMac() ? "⌃Space" : "Ctrl+Space", "Pick"],
  ["Shift+↑ ↓", "Pick a run"],
  ["Ctrl+A", "Pick all in sight"],
  ["Esc", "Let go of what is picked, then the page beside"],
  ["Del", "Move to the trash"],
];
const LIST_LETTERS: [string, string][] = [
  ["J K", "Move"],
  ["X", "Pick"],
  ["C", "Make a new one"],
  ["/", "Filter"],
  ["S D M T", "Set the status, the date, the place or a tag"],
];

/** The person's keys, by section: every command with a key. */
function keySections(keymap: Record<string, string[]>): Section[] {
  const mac = isMac();
  return KEY_SECTIONS.map(({ title, ids }) => ({
    title,
    rows: ids.filter((id) => keymap[id]?.length).map((id): [string, string] => [keymap[id]!.map((k) => formatBinding(k, mac)).join(" or "), commandLabel(id)]),
  }));
}

/** Every shortcut on one sheet, as Notion's "Keyboard shortcuts". */
export function ShortcutsHelp() {
  const keymap = useKeys((s) => s.keymap);
  const letters = usePrefs((s) => s.singleKeys);
  const close = () => useShell.getState().setShortcuts(false);
  const [anywhere, tabs, ...more] = keySections(keymap);
  const sections: Section[] = [
    anywhere!,
    { title: tabs!.title, rows: [...tabs!.rows, ...CLICKS.map(([keys, action]): [string, string] => [editorKeys(keys), action])] },
    { title: "In a list", rows: [...LISTS, ...(letters ? LIST_LETTERS : [])].map(([keys, action]): [string, string] => [editorKeys(keys), action]) },
    ...more.filter((section) => section.rows.length > 0),
    ...EDITOR_SHORTCUTS.map((section) => ({ ...section, rows: section.rows.map(([keys, action]): [string, string] => [editorKeys(keys), action]) })),
  ];
  return (
    <Modal plain label="Keyboard shortcuts" onClose={close} className="kasten-shortcuts">
      <div className="kasten-shortcuts-bar">
        <h2>Keyboard shortcuts</h2>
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
      <div className="kasten-shortcuts-grid">
        {sections.map((section) => (
          <section key={section.title}>
            <h3>{section.title}</h3>
            <table>
              <tbody>
                {section.rows.map(([keys, action]) => (
                  <tr key={keys + action}>
                    <td>{action}</td>
                    <td>
                      <kbd>{keys}</kbd>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}
      </div>
    </Modal>
  );
}
