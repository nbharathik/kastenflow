// A choice, several, or related pages, picked by typing: the list under the
// field narrows, Enter or Tab takes the one that fits, Backspace in an empty
// field takes the last one off again.

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";

import { boxOf } from "../browser/bounds";
import { useOccludes } from "../browser/occlusion";
import { say } from "../../lib/say";
import type { NoteMeta } from "../../lib/vault/types";
import { Icon } from "../../ui/Icon";
import { IconOrEmoji } from "../../ui/IconOrEmoji";
import { openLayer } from "../../ui/layers";
import { NOT_FOUND, relatedNote } from "../panel/links/related";
import { findNotes } from "../panel/properties/list-fields";
import { chipStyle, optionSwatch } from "../panel/properties/schemas";
import { asList } from "../panel/properties/values";
import { iconOf, titleOf } from "../workspace/names";
import { useWorkspace } from "../workspace/store";
import { whereIfShared } from "../workspace/where";
import type { FieldProps } from "./fields";
import { useListSpot } from "./use-list";

interface Offer {
  value: string;
  label: string;
  where?: string | null;
  note?: NoteMeta;
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export function PickField({ id, def, answer, onChange, aria }: FieldProps) {
  const notes = useWorkspace((s) => s.notes);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  const related = def.type === "relation";
  const several = related || def.type === "multi_select";
  const free = !related && def.options.length === 0;
  const picked = useMemo(() => (several ? asList(answer.value) : []), [several, answer.value]);
  const single = !several && typeof answer.value === "string" ? answer.value : "";
  const text = answer.text ?? single;
  const typed = answer.text?.trim() ?? "";

  const offers = useMemo<Offer[]>(() => {
    if (!open) return [];
    if (related) {
      const taken = new Set(picked.map((one) => relatedNote(notes, one)?.path ?? ""));
      return findNotes(notes, taken, typed).map((note) => ({ value: note.id ?? note.path, label: titleOf(note), where: whereIfShared(note, notes), note }));
    }
    const left = def.options.filter((option) => !picked.some((one) => same(one, option)));
    const q = typed.toLowerCase();
    // What begins with the letters stands before what only holds them.
    const rank = (option: string) => (option.toLowerCase().startsWith(q) ? 0 : 1);
    return left.filter((option) => option.toLowerCase().includes(q)).sort((a, b) => rank(a) - rank(b)).map((option) => ({ value: option, label: option }));
  }, [open, related, notes, picked, typed, def.options]);
  const shown = open && (offers.length > 0 || (typed !== "" && !free));
  const spot = useListSpot(shown, box, list, offers.length);
  const at = active < offers.length ? active : -1;

  useOccludes(shown, () => (list.current ? boxOf(list.current.getBoundingClientRect()) : null));
  // Escape is for the list while it is open, not for a dialog the form is in.
  useEffect(() => {
    if (!shown) return;
    const layer = openLayer();
    return () => layer.close();
  }, [shown]);
  useEffect(() => {
    list.current?.children[at]?.scrollIntoView({ block: "nearest" });
  }, [at]);

  const take = ({ value, label }: Offer) => {
    setActive(-1);
    if (several) {
      onChange({ value: [...picked, value], text: undefined });
      say(`Added ${label}`, { about: "form choice" });
    } else {
      onChange({ value, text: undefined });
      setOpen(false);
    }
    input.current?.focus({ preventScroll: true });
  };
  /** What is typed is one of the choices, or may be anything. Whether something was taken. */
  const takeTyped = (): boolean => {
    if (typed === "" || related) return false;
    const value = free ? typed : def.options.find((option) => same(option, typed));
    if (value === undefined) return false;
    if (!several) onChange({ value, text: undefined });
    else onChange({ value: picked.some((one) => same(one, value)) ? picked : [...picked, value], text: undefined });
    return true;
  };
  const remove = (value: string) => {
    onChange({ value: picked.filter((one) => one !== value) });
    input.current?.focus({ preventScroll: true });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || event.ctrlKey || event.metaKey) return;
    const own = () => {
      event.preventDefault();
      event.stopPropagation();
    };
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (event.altKey) return;
      own();
      if (!open) setOpen(true);
      const step = event.key === "ArrowDown" ? 1 : -1;
      if (offers.length > 0) setActive(at < 0 ? (step > 0 ? 0 : offers.length - 1) : (at + step + offers.length) % offers.length);
    } else if (event.key === "Enter" && !event.shiftKey && shown && at >= 0) {
      own();
      take(offers[at]!);
    } else if (event.key === "Enter" && several && typed !== "" && takeTyped()) {
      own();
    } else if (event.key === "Tab" && shown && typed !== "" && at >= 0) {
      // Taken on the way to the next field; the browser goes there.
      const offer = offers[at]!;
      onChange({ value: several ? [...picked, offer.value] : offer.value, text: undefined });
    } else if (event.key === "Escape" && open) {
      own();
      setOpen(false);
      setActive(-1);
    } else if (event.key === "Backspace" && several && text === "" && picked.length > 0) {
      own();
      remove(picked.at(-1)!);
    } else if (event.key === "," && several && free && typed !== "") {
      own();
      takeTyped();
    }
  };

  return (
    <div
      ref={box}
      className="kasten-form-pick ui-field"
      data-invalid={aria["aria-invalid"] ? "" : undefined}
      onMouseDown={(event) => {
        // Beside the words in the frame: the keys go to the field.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        input.current?.focus();
      }}
    >
      {picked.map((value) => {
        const note = related ? relatedNote(notes, value) : undefined;
        const name = note ? titleOf(note) : value;
        return (
          <span key={value} className={`kasten-form-chip${related && !note ? " is-missing" : ""}`} title={related && !note ? NOT_FOUND : undefined} style={related ? undefined : chipStyle(optionSwatch(value, def.options))}>
            {note && <IconOrEmoji icon={iconOf(note)} />}
            <span className="truncate">{name}</span>
            <button type="button" tabIndex={-1} aria-label={`Remove ${name}`} onClick={() => remove(value)}>
              <Icon name="close" className="size-3" />
            </button>
          </span>
        );
      })}
      <input
        ref={input}
        id={id}
        type="text"
        role="combobox"
        autoComplete="off"
        aria-autocomplete="list"
        aria-expanded={shown}
        aria-controls={shown ? listId : undefined}
        aria-activedescendant={shown && at >= 0 ? `${listId}-${at}` : undefined}
        {...aria}
        value={text}
        placeholder={picked.length > 0 ? undefined : related ? "Find a page" : several ? "Pick or type" : free ? undefined : "Pick one"}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onChange={(event) => {
          const next = event.target.value;
          onChange(several ? { text: next || undefined } : { value: undefined, text: next || undefined });
          setOpen(true);
          setActive(next.trim() && !free ? 0 : -1);
        }}
        onBlur={() => {
          setOpen(false);
          setActive(-1);
          takeTyped();
        }}
        onKeyDown={onKeyDown}
      />
      {!several && <Icon name="chevron-down" className="kasten-form-caret size-3.5" />}
      {shown &&
        createPortal(
          <ul ref={list} id={listId} role="listbox" aria-label={def.key} className="kasten-form-list" style={spot ? { left: spot.left, top: spot.top, width: spot.width, maxHeight: spot.maxHeight } : { opacity: 0, left: 0, top: 0 }} onMouseDown={(event) => event.preventDefault()}>
            {offers.length === 0 && <li className="kasten-form-none">{related ? "No page matches" : "None of the choices"}</li>}
            {offers.map((offer, i) => (
              <li key={offer.value} id={`${listId}-${i}`} role="option" aria-selected={i === at} onMouseMove={() => i !== at && setActive(i)} onClick={() => take(offer)}>
                {offer.note ? <IconOrEmoji icon={iconOf(offer.note)} /> : <span className="kasten-form-dot" style={chipStyle(optionSwatch(offer.value, def.options))} />}
                <span className="truncate">{offer.label}</span>
                {offer.where && <span className="kasten-form-where">{offer.where}</span>}
              </li>
            ))}
          </ul>,
          document.body,
        )}
    </div>
  );
}
