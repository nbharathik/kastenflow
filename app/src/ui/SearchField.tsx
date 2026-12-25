// A search box: icon, clear button, Escape clears. 28px, or 24px with size="sm".

import "./kit.css";
// Says how the focus came here: the ring is only for Tab.
import "./last-input";

import { useRef, type InputHTMLAttributes, type RefObject } from "react";

import { Icon } from "./Icon";
import { Kbd } from "./Kbd";

interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  /** Also the field's accessible name. */
  placeholder?: string;
  size?: "md" | "sm";
  className?: string;
  /** The key that comes here ("/"), shown while the field is empty. */
  keys?: string;
  /** The input itself, for a view that puts the cursor in it. */
  field?: RefObject<HTMLInputElement | null>;
  /** More for the input itself: what `useListField` gives a field that drives a list. */
  input?: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "size">;
}

export function SearchField({ value, onChange, placeholder = "Search", size = "md", className = "", keys, field, input: more }: SearchFieldProps) {
  const own = useRef<HTMLInputElement>(null);
  const input = field ?? own;
  return (
    <div className={`ui-search${size === "sm" ? " is-sm" : ""} ${className}`}>
      <Icon name="search" className="size-[15px]" />
      <input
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
      {!value && keys && <Kbd keys={keys} />}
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
