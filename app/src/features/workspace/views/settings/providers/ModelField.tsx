// The model a provider's chats start with: typed, or picked from the models
// the provider lists, with a good one to start with named under the field.

import { useId, useRef, useState, type KeyboardEvent } from "react";

import { LinkButton } from "./Field";
import { useModels, type Models } from "./use-models";

interface FieldProps {
  value: string;
  onChange(model: string): void;
  placeholder: string;
  autoFocus?: boolean;
  /** What the list depends on; a new value forgets the list. */
  source: string;
  /** Whether the provider can be asked yet. */
  ready: boolean;
  /** Asks the provider for its models; rejects with why not. */
  list(): Promise<string[]>;
}

/** The field on its own, listing the models when the person asks. */
export function ModelField({ source, list, ...rest }: FieldProps) {
  return <ModelInput {...rest} listing={useModels({ source, list })} />;
}

interface InputProps extends Pick<FieldProps, "value" | "onChange" | "placeholder" | "autoFocus" | "ready"> {
  listing: Models;
  /** The model to start with, offered while the field is empty. */
  suggestion?: string | null;
  /** The reason is said elsewhere, such as beside the key it is about. */
  errorElsewhere?: boolean;
}

export function ModelInput({ value, onChange, placeholder, autoFocus, ready, listing, suggestion, errorElsewhere = false }: InputProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const { models, loading } = listing;
  const error = errorElsewhere ? null : listing.error;

  const typed = value.trim().toLowerCase();
  // All of them until something not in the list is typed; then the matches.
  const shown = !models ? [] : !typed || models.some((m) => m.toLowerCase() === typed) ? models : models.filter((m) => m.toLowerCase().includes(typed));
  const listed = open && shown.length > 0;

  const load = async () => {
    if (await listing.ask()) setOpen(true);
  };

  const options = () => [...(box.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])];
  const pick = (model: string) => {
    onChange(model);
    setOpen(false);
    input.current?.focus();
  };
  const close = (event: KeyboardEvent) => {
    // Escape closes the list, not the form around it.
    event.stopPropagation();
    setOpen(false);
    input.current?.focus();
  };

  const onInputKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" && models) {
      event.preventDefault();
      setOpen(true);
      // The list is drawn first when it was closed.
      requestAnimationFrame(() => (options().find((o) => o.getAttribute("aria-selected") === "true") ?? options()[0])?.focus());
    } else if (event.key === "Escape" && open) close(event);
  };
  const onListKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const all = options();
    const at = all.indexOf(document.activeElement as HTMLElement);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const next = event.key === "ArrowDown" ? Math.min(at + 1, all.length - 1) : at - 1;
      if (next < 0) input.current?.focus();
      else all[next]?.focus();
    } else if ((event.key === "Enter" || event.key === " ") && at >= 0) {
      event.preventDefault();
      pick(all[at]!.textContent ?? "");
    } else if (event.key === "Escape") close(event);
  };

  const count = models ? `${models.length === 1 ? "1 model" : `${models.length} models`} listed: pick one, or type a name.` : null;
  const offer = suggestion && !typed && models ? suggestion : null;
  return (
    <div
      className="flex min-w-0 flex-col gap-1"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <label htmlFor={id} className="text-13 font-medium text-muted">
        Model
      </label>
      <div className="flex gap-2">
        <input
          id={id}
          ref={input}
          className="ui-field min-w-0 flex-1"
          data-field="model"
          value={value}
          autoFocus={autoFocus}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={listed}
          aria-controls={listed ? `${id}-list` : undefined}
          aria-describedby={`${id}-note`}
          placeholder={placeholder}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => {
            onChange(e.target.value);
            if (models) setOpen(true);
          }}
          onClick={() => models && setOpen(true)}
          onKeyDown={onInputKey}
        />
        {!errorElsewhere && (ready || loading) && (
          <button type="button" className="ui-btn h-8 min-w-28 shrink-0 justify-center" disabled={loading} onClick={() => (models ? setOpen(!open) : void load())}>
            {loading ? "Listing…" : models ? (open ? "Hide models" : "Show models") : listing.error ? "Try again" : "List models"}
          </button>
        )}
      </div>
      {offer && (
        <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-12 text-muted">
          A good one to start with:
          <LinkButton label={`Use ${offer}`} onClick={() => pick(offer)}>
            <span className="[overflow-wrap:anywhere]">{offer}</span>
          </LinkButton>
        </div>
      )}
      {listed && (
        <div ref={box} id={`${id}-list`} role="listbox" aria-label="Models" className="max-h-48 overflow-y-auto rounded-md border border-line bg-canvas py-1 shadow-card" onKeyDown={onListKey}>
          {shown.map((model) => (
            <div
              key={model}
              role="option"
              aria-selected={model === value.trim()}
              tabIndex={-1}
              className="cursor-pointer truncate px-2.5 py-1 text-13 outline-none hover:bg-hover focus:bg-hover aria-selected:font-medium aria-selected:text-accent"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(model)}
            >
              {model}
            </div>
          ))}
        </div>
      )}
      <div id={`${id}-note`} role={error ? "alert" : "status"} className={`text-12 empty:hidden [overflow-wrap:anywhere] ${error ? "text-danger" : "text-muted"}`}>
        {error ?? count}
      </div>
    </div>
  );
}
