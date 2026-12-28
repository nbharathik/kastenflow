// A search box: icon, clear button, Escape clears. 28px, or 24px with size="sm".
// With `main` it is a view's own field, the same in every view: as wide, and
// "/" goes to it.

import "./kit.css";
// Says how the focus came here: the ring is only for Tab.
import "./last-input";

import { useEffect, useRef, type InputHTMLAttributes, type RefObject } from "react";

import { usePrefs } from "../features/workspace/prefs";
import { freeKey, inFocusedPane, modalOpen } from "../lib/keys";
import { Icon } from "./Icon";
import { Kbd } from "./Kbd";

interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  /** Also the field's accessible name. */
  placeholder?: string;
  size?: "md" | "sm";
  className?: string;
  /** The view's own field to find something in it. */
  main?: boolean;
  /** The input itself, for a view that puts the cursor in it. */
  field?: RefObject<HTMLInputElement | null>;
  /** More for the input itself: what `useListField` gives a field that drives a list. */
  input?: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "size">;
}

export function SearchField({ value, onChange, placeholder = "Search", size = "md", className = "", main = false, field, input: more }: SearchFieldProps) {
  const own = useRef<HTMLInputElement>(null);
  const input = field ?? own;
  // A single key, so it goes with the letters when those are turned off.
  const slash = usePrefs((s) => s.singleKeys) && main;
  useEffect(() => {
    if (!slash) return;
    const onKey = (event: KeyboardEvent) => {
      const el = input.current;
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey || !freeKey(event) || modalOpen() || !inFocusedPane(el)) return;
      event.preventDefault();
      el?.focus();
      el?.select();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [slash, input]);
  return (
    <div className={`ui-search${size === "sm" ? " is-sm" : ""}${main ? " is-main" : ""} ${className}`}>
      <Icon name="search" className="size-[15px]" />
      <input
        {...(main ? { role: "searchbox" } : {})}
        {...(slash ? { "aria-keyshortcuts": "/" } : {})}
        {...more}
        ref={input}
        type="text"
        value={value}
        placeholder={placeholder}
        aria-label={placeholder}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape" && value) {
            event.preventDefault();
            event.stopPropagation();
            onChange("");
          } else more?.onKeyDown?.(event);
        }}
      />
      {!value && slash && <Kbd keys="/" />}
      {value && (
        <button
          type="button"
          className="ui-chip-x"
          aria-label="Clear search"
          onClick={() => {
            onChange("");
            input.current?.focus();
          }}
        >
          <Icon name="close" className="size-3" />
        </button>
      )}
    </div>
  );
}
