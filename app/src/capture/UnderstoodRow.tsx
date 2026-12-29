// The row under a field that takes a thought: what was understood, each part
// with a way to leave it as words; while a tag or a project is being typed,
// the ones there are.

import "./thought-row.css";

import { useId } from "react";

import { shortDay } from "../lib/dates";
import type { ThoughtPart } from "../lib/read-thought";
import { Chip } from "../ui/Chip";
import { Icon, type IconName } from "../ui/Icon";
import type { RowProps } from "./ThoughtRow";

const ICONS: Record<ThoughtPart["kind"], IconName> = { todo: "tasks", when: "calendar", repeat: "refresh", project: "project", tag: "tag", link: "link" };

/** A part in words: "Sat, Dec 26, 14:30". */
export function partWords(part: ThoughtPart, clips = false): string {
  switch (part.kind) {
    case "todo":
      return "To-do";
    case "when":
      return `${shortDay(part.day)}${part.time ? `, ${part.time}` : ""}`;
    case "repeat":
      return `E${part.rule.slice(1)}`.replace(/\b(?:mon|tues|wednes|thurs|fri|satur|sun)day/g, (day) => day.charAt(0).toUpperCase() + day.slice(1));
    case "project":
      return part.title;
    case "tag":
      return part.tag;
    case "link":
      return clips ? "Keeps the page's text" : "Link";
  }
}

export function UnderstoodRow({ field, clips = false, className = "" }: RowProps) {
  const id = useId();
  const { parts, suggestions, active } = field;
  if (suggestions.length > 0) {
    return (
      <div className={`kasten-thought-row ${className}`}>
        <ul role="listbox" aria-label={suggestions[0]!.kind === "tag" ? "Tags" : "Projects"} className="kasten-thought-list">
          {suggestions.map((s, i) => (
            <li
              key={s.key}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === active}
              className={`kasten-thought-option${i === active ? " is-active" : ""}`}
              // The press, not the click: the field keeps its focus.
              onMouseDown={(event) => {
                event.preventDefault();
                field.accept(s);
              }}
            >
              <Icon name={ICONS[s.kind]} className="size-3" />
              <span className="kasten-thought-name">{s.label}</span>
            </li>
          ))}
        </ul>
        <span className="kasten-thought-key" aria-hidden="true">
          Tab
        </span>
      </div>
    );
  }
  if (parts.length === 0) return null;
  return (
    <div className={`kasten-thought-row ${className}`} role="group" aria-label="Understood">
      {parts.map((part) => {
        const words = partWords(part, clips);
        return (
          <Chip key={`${part.kind} ${part.key}`} label={words} onRemove={part.kind === "link" ? undefined : () => field.leave(part)}>
            <Icon name={ICONS[part.kind]} className="size-3" />
            <span className="kasten-thought-name">{words}</span>
          </Chip>
        );
      })}
    </div>
  );
}
