// What a person can change in a smart page without its code: a button that
// opens a small panel with one row for each setting the page declares. The
// page shows a change at once; it is kept when the field is left.

import "../pages/editor/styles/tokens.css";
import "../pages/page/popups.css";
import "./settings-panel.css";

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";

import { SETTING_COLORS, type PageSetting, type SettingValue } from "../../lib/vault/smart-types";
import { besideButton, naturalSize, windowSize, type MenuSpot } from "../../shell/menu-place";
import { IconButton } from "../../ui/Button";
import { DateField } from "../../ui/DateField";
import type { IconName } from "../../ui/Icon";
import { Popup } from "../pages/page/Popup";
import { useWorkspace } from "../workspace/store";
import type { Settings } from "./use-settings";

interface ButtonProps {
  settings: Settings;
  /** What the button and the panel are called. */
  label: string;
  icon?: IconName;
  size?: "sm" | "md";
  /** What else is in the panel, under the settings. */
  children?: ReactNode;
  /** The panel opened or closed. */
  onOpen?(open: boolean): void;
}

export function SettingsButton({ settings, label, icon = "sliders", size = "sm", children, onOpen }: ButtonProps) {
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const turn = (next: boolean) => {
    setOpen(next);
    onOpen?.(next);
  };
  return (
    <>
      <IconButton ref={button} icon={icon} label={label} size={size} aria-haspopup="dialog" aria-expanded={open} onClick={() => turn(!open)} />
      {open && (
        <SidePopup label={label} anchor={button} onClose={() => turn(false)}>
          {settings.list.length > 0 && <SettingsPanel settings={settings} />}
          {children}
        </SidePopup>
      )}
    </>
  );
}

/** A panel under its button, drawn at the top of the page so that no pane cuts it off. It follows the button as the page scrolls. */
function SidePopup({ label, anchor, onClose, children }: { label: string; anchor: RefObject<HTMLElement | null>; onClose(): void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState<MenuSpot | null>(null);
  useLayoutEffect(() => {
    const place = () => {
      const panel = box.current?.querySelector<HTMLElement>(".kasten-smart-settings-box");
      const button = anchor.current?.getBoundingClientRect();
      if (panel && button) setSpot(besideButton(button, naturalSize(panel), windowSize(), "right"));
    };
    const moved = (event: Event) => {
      if (event.type !== "scroll" || !box.current?.contains(event.target as Node)) place();
    };
    place();
    window.addEventListener("resize", moved);
    window.addEventListener("scroll", moved, true);
    return () => {
      window.removeEventListener("resize", moved);
      window.removeEventListener("scroll", moved, true);
    };
  }, [anchor]);
  // The page's own shortcuts stay out of what is typed here; the window's still hear theirs.
  const onKeyDown = (event: KeyboardEvent) => {
    if (!event.ctrlKey && !event.metaKey && !event.altKey) event.stopPropagation();
  };
  return createPortal(
    <div ref={box} className="fixed z-(--z-popover)" style={spot ? { left: spot.left, top: spot.top } : { left: 0, top: 0, opacity: 0 }} onKeyDown={onKeyDown}>
      <Popup label={label} anchor={anchor} onClose={onClose} className="kasten-smart-settings-box" style={{ maxHeight: spot?.maxHeight }}>
        {children}
      </Popup>
    </div>,
    document.body,
  );
}

/** One row for each setting. */
export function SettingsPanel({ settings }: { settings: Settings }) {
  return (
    <div className="kasten-smart-settings">
      {settings.list.map((setting) => (
        <Row key={setting.key} setting={setting} settings={settings} />
      ))}
    </div>
  );
}

function Row({ setting, settings }: { setting: PageSetting; settings: Settings }) {
  const id = useId();
  const save = (value: SettingValue) => settings.save(setting.key, value);
  return (
    <div className="kasten-smart-setting">
      <label htmlFor={id} id={`${id}-name`}>
        {setting.label}
      </label>
      <Field id={id} setting={setting} onShow={(value) => settings.show(setting.key, value)} onSave={save} />
      <span className="kasten-smart-setting-back">{setting.value !== setting.default && <IconButton icon="undo" size="sm" label={`Put “${setting.label}” back to its default`} onClick={() => save(setting.default)} />}</span>
    </div>
  );
}

interface FieldProps {
  id: string;
  setting: PageSetting;
  onShow(value: SettingValue): void;
  onSave(value: SettingValue): void;
}

function Field({ id, setting, onShow, onSave }: FieldProps) {
  const { type, value, label } = setting;
  switch (type) {
    case "toggle":
      return <input id={id} type="checkbox" role="switch" className="kasten-smart-switch" checked={value === true} onChange={(event) => onSave(event.target.checked)} />;
    case "choice":
      return (
        <select id={id} className="ui-field" value={String(value)} onChange={(event) => onSave(event.target.value)}>
          {setting.options.map((option) => (
            <option key={option}>{option}</option>
          ))}
        </select>
      );
    case "color":
      return (
        <div className="kasten-smart-colours" role="radiogroup" aria-labelledby={`${id}-name`}>
          {SETTING_COLORS.map((name) => (
            <label key={name} title={COLOUR_NAMES[name]} data-colour={name}>
              <input type="radio" name={id} aria-label={COLOUR_NAMES[name]} checked={value === name} onChange={() => onSave(name)} />
            </label>
          ))}
        </div>
      );
    case "date":
      return <DateField id={id} label={label} value={String(value)} onChange={(day) => onSave(day ?? "")} />;
    default:
      return <Typed id={id} setting={setting} onShow={onShow} onSave={onSave} />;
  }
}

const COLOUR_NAMES: Record<(typeof SETTING_COLORS)[number], string> = { accent: "Accent", blue: "Blue", green: "Green", amber: "Amber", red: "Red", purple: "Purple", teal: "Teal", grey: "Grey" };

/** The value a text stands for, or null when it stands for none. */
export function typedValue(setting: Pick<PageSetting, "type" | "min" | "max">, text: string): SettingValue | null {
  if (setting.type === "tag") return text.trim().replace(/^#+/, "") || null;
  if (setting.type !== "number") return text;
  const number = Number(text.trim());
  if (!text.trim() || !Number.isFinite(number)) return null;
  return Math.min(setting.max ?? Infinity, Math.max(setting.min ?? -Infinity, number));
}

/** A text, a number or a tag. The page follows each letter; it is kept on Enter or when the field is left, as one change. */
function Typed({ id, setting, onShow, onSave }: FieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const tags = useTagNames(setting.type === "tag");
  const settle = () => {
    if (draft === null) return;
    const value = typedValue(setting, draft);
    setDraft(null);
    if (value !== null) onSave(value);
  };
  // Closed with the word still in the field: it is kept all the same.
  const last = useRef(settle);
  useEffect(() => {
    last.current = settle;
  });
  useEffect(() => () => last.current(), []);
  return (
    <>
      <input
        id={id}
        className="ui-field"
        type={setting.type === "number" ? "number" : "text"}
        min={setting.min ?? undefined}
        max={setting.max ?? undefined}
        list={setting.type === "tag" ? `${id}-tags` : undefined}
        value={draft ?? String(setting.value)}
        onChange={(event) => {
          setDraft(event.target.value);
          const value = typedValue(setting, event.target.value);
          if (value !== null) onShow(value);
        }}
        onBlur={settle}
        onKeyDown={(event) => event.key === "Enter" && settle()}
      />
      {setting.type === "tag" && (
        <datalist id={`${id}-tags`}>
          {tags.map((tag) => (
            <option key={tag} value={tag} />
          ))}
        </datalist>
      )}
    </>
  );
}

/** The tags of the vault's notes, read once as the panel opens. */
function useTagNames(wanted: boolean): string[] {
  const [names] = useState(() => (wanted ? [...new Set(useWorkspace.getState().notes.flatMap((note) => note.tags))].sort() : []));
  return names;
}
