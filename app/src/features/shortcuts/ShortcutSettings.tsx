// Settings → Keyboard shortcuts: every command with its keys. Click a key to
// record another; Backspace removes it and Escape cancels. A key another
// command has is not taken before the person says so.

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { useShell } from "../../lib/store";
import { Button, IconButton } from "../../ui/Button";
import { usePrefs } from "../workspace/prefs";
import { commandHits, commandRowId } from "../workspace/views/settings/command-search";
import { leavesOnEscape } from "../workspace/views/settings/drafts";
import { rowDomId } from "../workspace/views/settings/index";
import { Block, Group, Row, Switch } from "../workspace/views/settings/parts";
import { useSettingsView } from "../workspace/views/settings/view";
import { KEY_SECTIONS, commandLabel, isCommand } from "./catalog";
import { CommandHits } from "./CommandHits";
import { bindingOf, canBind, DEFAULT_KEYS, formatBinding, isMac } from "./keymap";
import { textUseOf } from "./sheet";
import { keyLabel, useKeys } from "./store";

export function ShortcutSettings() {
  const keymap = useKeys((s) => s.keymap);
  const overrides = useKeys((s) => s.overrides);
  const [recording, setRecording] = useState<string | null>(null);
  const [note, setNote] = useState<({ id: string } & Said) | null>(null);
  const [filter, setFilter] = useState("");
  const [onlyChanged, setOnlyChanged] = useState(false);
  // While Settings is searched, the commands whose names the words find are lines that open their row.
  const view = useSettingsView();
  const hits = useMemo(() => (view.matching === null ? [] : commandHits(view.words)), [view.matching, view.words]);

  const sections = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const shown = (id: string) => isCommand(id) && (!onlyChanged || id in overrides) && (!q || commandLabel(id).toLowerCase().includes(q) || keyLabel(keymap, id).toLowerCase().includes(q));
    return KEY_SECTIONS.map((s) => ({ ...s, ids: s.ids.filter(shown) })).filter((s) => s.ids.length > 0);
  }, [filter, keymap, onlyChanged, overrides]);

  const changed = Object.keys(overrides).length;
  const resetAll = () => {
    useKeys.getState().resetAll();
    setNote(null);
    setOnlyChanged(false);
  };
  const letters = usePrefs((s) => s.singleKeys);
  const tips = usePrefs((s) => s.keyTips);
  const sheetKey = keyLabel(keymap, "shortcuts");
  return (
    <Group title="Keyboard shortcuts" found={hits.length > 0}>
      <Row id="shortcuts.sheet" detail={[sheetKey, letters ? "? when you are not typing" : ""].filter(Boolean).join(", or ") || undefined}>
        <Button size="sm" icon="keyboard" onClick={() => useShell.getState().setShortcuts(true)}>
          Show
        </Button>
      </Row>
      <Switch id="shortcuts.letters" checked={letters} usual onChange={(singleKeys) => usePrefs.getState().set({ singleKeys })} />
      <Switch id="shortcuts.tips" checked={tips} usual onChange={(keyTips) => usePrefs.getState().set({ keyTips })} />
      {hits.length > 0 && <CommandHits ids={hits} />}
      <Block id="shortcuts.editor" titled modified={changed > 0} onReset={resetAll}>
        <div className="kasten-set-filter">
          <input
            type="search"
            aria-label="Find a command"
            placeholder="Find a command or key"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            onKeyDown={(e) => {
              // Escape clears it first, as it does the window's own search, and closes Settings the next time.
              if (e.key !== "Escape" || !filter) return;
              e.preventDefault();
              setFilter("");
            }}
            className="ui-field kasten-set-find"
          />
          {changed > 0 && (
            <Button size="sm" aria-pressed={onlyChanged} onClick={() => setOnlyChanged(!onlyChanged)}>
              Changed ({changed})
            </Button>
          )}
        </div>
        {sections.map((section) => (
          <div key={section.title} role="group" aria-label={section.title}>
            <div className="kasten-set-keys-title">{section.title}</div>
            {section.ids.map((id) => (
              <KeyRow
                key={id}
                id={id}
                keys={keymap[id] ?? []}
                changed={id in overrides}
                recording={recording === id}
                note={note?.id === id ? note : null}
                onRecord={(on) => {
                  setRecording(on ? id : null);
                  if (on) setNote(null);
                }}
                onNote={(said) => setNote(said && { id, ...said })}
              />
            ))}
          </div>
        ))}
        {sections.length === 0 && <p className="kasten-set-quiet">No command matches “{filter.trim()}”.</p>}
      </Block>
    </Group>
  );
}

/** What a row says about the key just pressed; `clash` is a key another command has, waiting for an answer. */
interface Said {
  text: string;
  clash?: string;
}

interface KeyRowProps {
  id: string;
  keys: readonly string[];
  changed: boolean;
  recording: boolean;
  note: Said | null;
  onRecord(on: boolean): void;
  onNote(said: Said | null): void;
}

function KeyRow({ id, keys, changed, recording, note, onRecord, onNote }: KeyRowProps) {
  const mac = isMac();
  const label = commandLabel(id);
  // A search can open the editor at this command's row, and the row is marked for a moment.
  const row = commandRowId(id);
  const usual = DEFAULT_KEYS[id]?.map((k) => formatBinding(k, mac)).join(" or ");
  const flash = useSettingsView().flash === row;
  const change = useRef<HTMLButtonElement>(null);
  const record = (event: KeyboardEvent<HTMLButtonElement>) => {
    const plain = !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey;
    // Tab still moves on, which ends recording.
    if (plain && event.key === "Tab") return;
    event.preventDefault();
    event.stopPropagation();
    if (plain && event.key === "Escape") return onRecord(false);
    if (plain && (event.key === "Backspace" || event.key === "Delete")) {
      useKeys.getState().set(id, null);
      return onRecord(false);
    }
    const binding = bindingOf(event.nativeEvent, mac);
    if (!binding) return;
    const name = formatBinding(binding, mac);
    if (!canBind(binding)) return onNote({ text: `${name} would run while typing; add ${mac ? "⌘, ⌃ or ⌥" : "Ctrl or Alt"}` });
    onRecord(false);
    const owner = useKeys.getState().lookup.get(binding);
    if (owner && owner !== id) return onNote({ text: `${name} is the key for “${commandLabel(owner)}”.`, clash: binding });
    take(binding);
  };
  const take = (binding: string) => {
    const took = useKeys.getState().set(id, binding);
    const inText = textUseOf(binding);
    const said = [took.length ? `Taken from ${took.map(commandLabel).join(", ")}.` : "", inText ? `In a text this key does something else: ${inText.toLowerCase()}.` : ""].filter(Boolean).join(" ");
    onNote(said ? { text: said } : null);
    change.current?.focus();
  };
  const remove = () => {
    useKeys.getState().set(id, null);
    change.current?.focus();
  };
  const keep = () => {
    onNote(null);
    change.current?.focus();
  };
  useEffect(() => {
    if (recording) change.current?.focus();
  }, [recording]);
  return (
    <div id={rowDomId(row)} className={`kasten-set-key${flash ? " is-flash" : ""}`}>
      <div className="min-w-0 flex-1">
        <div className="truncate text-13">{label}</div>
        {note && (
          <div role="status" className="text-12 text-muted">
            {note.text}
          </div>
        )}
        {note?.clash && (
          <div className="kasten-set-clash" onKeyDown={leavesOnEscape(keep)}>
            <Button size="sm" autoFocus onClick={() => take(note.clash!)}>
              Use it here instead
            </Button>
            <Button size="sm" tone="quiet" onClick={keep}>
              Leave it
            </Button>
          </div>
        )}
      </div>
      <button
        type="button"
        aria-label={`Change the key for ${label}`}
        aria-pressed={recording}
        data-takes-keys={recording || undefined}
        ref={change}
        onClick={() => onRecord(!recording)}
        onKeyDown={recording ? record : undefined}
        onBlur={() => recording && onRecord(false)}
        className={`flex min-h-7 min-w-[92px] flex-wrap items-center justify-end gap-1 rounded-md px-1.5 py-0.5 text-12 transition-colors ${recording ? "bg-soft text-accent ring-1 ring-accent/60" : "hover:bg-hover"}`}
      >
        {recording ? (
          "Press keys…"
        ) : keys.length ? (
          keys.map((k) => (
            <kbd key={k} className="ui-kbd">
              {formatBinding(k, mac)}
            </kbd>
          ))
        ) : (
          <span className="text-muted">Add key</span>
        )}
      </button>
      <span className="flex w-14 justify-end gap-0.5">
        {keys.length > 0 && !recording && <IconButton icon="close" label={`Remove the key for ${label}`} title="Remove" size="sm" onClick={remove} />}
        {changed && !recording && (
          <IconButton
            icon="undo"
            label={`Reset ${label}`}
            title={usual ? `Back to ${usual}` : "Back to no key"}
            size="sm"
            onClick={() => {
              const took = useKeys.getState().set(id, undefined);
              // This button goes, and with it the focus.
              change.current?.focus();
              onNote(took.length ? { text: `Taken from ${took.map(commandLabel).join(", ")}.` } : null);
            }}
          />
        )}
      </span>
    </div>
  );
}
