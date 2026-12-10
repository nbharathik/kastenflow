// A search box: icon, clear button, Escape clears. 28px, or 24px with size="sm".

import "./kit.css";

import { useRef } from "react";

import { Icon } from "./Icon";

interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  /** Also the field's accessible name. */
  placeholder?: string;
  size?: "md" | "sm";
  className?: string;
}

export function SearchField({ value, onChange, placeholder = "Search", size = "md", className = "" }: SearchFieldProps) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className={`ui-search${size === "sm" ? " is-sm" : ""} ${className}`}>
      <Icon name="search" className="size-[15px]" />
      <input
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
          }
        }}
      />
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
