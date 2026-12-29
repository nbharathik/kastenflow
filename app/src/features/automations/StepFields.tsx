// One step in the editor: what it does, its fields, and the buttons that move
// it or take it out.

import { useId, type ReactNode } from "react";

import { IconButton } from "../../ui/Button";
import { Icon, type IconName } from "../../ui/Icon";
import { Segmented } from "../../ui/Segmented";
import { titleOf } from "../workspace/names";
import { useWorkspace } from "../workspace/store";
import { projects, tagCounts, templateName, templates } from "../workspace/tree";
import { REPORTS, STEP_NAMES, type StepKind } from "./draft";
import type { Into, Report, Step } from "./types";

export const STEP_ICONS: Record<StepKind, IconName> = { "add-tag": "tag", "remove-tag": "tag", move: "move-to", journal: "journal", create: "template", fill: "text", ask: "agent" };

/** A problem, beside the field it is about. */
export const Problem = ({ id, children }: { id?: string; children?: ReactNode }) =>
  children ? (
    <p id={id} className="kasten-auto-problem">
      {children}
    </p>
  ) : null;

/** A tag to type, with the vault's tags offered. */
export function TagField({ label, value, invalid, describedBy, onChange }: { label: string; value: string; invalid?: boolean; describedBy?: string; onChange(tag: string): void }) {
  const id = useId();
  const notes = useWorkspace((s) => s.notes);
  return (
    <>
      <input className="ui-field" aria-label={label} aria-invalid={invalid || undefined} aria-describedby={describedBy} placeholder="#tag" list={id} autoComplete="off" spellCheck={false} value={value} onChange={(event) => onChange(event.target.value)} />
      <datalist id={id}>
        {tagCounts(notes).map(({ tag }) => (
          <option key={tag} value={tag} />
        ))}
      </datalist>
    </>
  );
}

function ProjectField({ value, none, onChange }: { value: string | undefined; none: string; onChange(project: string | undefined): void }) {
  const notes = useWorkspace((s) => s.notes);
  const list = projects(notes);
  return (
    <select className="ui-field" aria-label="Where to" value={value ?? ""} onChange={(event) => onChange(event.target.value || undefined)}>
      <option value="">{none}</option>
      {/* A project that is gone is still named, so that saving does not change it unseen. */}
      {value && !list.some((p) => p.project === value) && <option value={value}>{value}</option>}
      {list.map((project) => (
        <option key={project.path} value={project.project!}>
          {titleOf(project)}
        </option>
      ))}
    </select>
  );
}

function Fields({ step, invalid, describedBy, hint, onChange }: { step: Exclude<Step, { kind: "ask" }>; invalid: boolean; describedBy?: string; hint: string; onChange(step: Step): void }) {
  const notes = useWorkspace((s) => s.notes);
  const told = { "aria-invalid": invalid || undefined, "aria-describedby": describedBy };
  switch (step.kind) {
    case "add-tag":
    case "remove-tag":
      return <TagField label="Tag" value={step.tag} invalid={invalid} describedBy={describedBy} onChange={(tag) => onChange({ ...step, tag })} />;
    case "move":
      return <ProjectField value={step.project} none="To the Inbox" onChange={(project) => onChange({ kind: "move", ...(project ? { project } : {}) })} />;
    case "journal":
      return (
        <>
          <input className="ui-field" aria-label="The line" {...told} value={step.text} onChange={(event) => onChange({ ...step, text: event.target.value })} />
          <p className="kasten-auto-hint">{hint}</p>
        </>
      );
    case "create": {
      const names = templates(notes).map(templateName);
      return (
        <>
          <div className="kasten-auto-pair">
            <select className="ui-field" aria-label="Template" {...told} value={step.template} onChange={(event) => onChange({ ...step, template: event.target.value })}>
              <option value="">Pick a template</option>
              {step.template && !names.includes(step.template) && <option value={step.template}>{step.template}</option>}
              {names.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
            <ProjectField
              value={step.project}
              none="In no project"
              onChange={(project) => {
                const { project: _, ...rest } = step;
                onChange(project ? { ...rest, project } : rest);
              }}
            />
          </div>
          <input className="ui-field" aria-label="Title of the page" placeholder="Title of the page" {...told} value={step.title} onChange={(event) => onChange({ ...step, title: event.target.value })} />
          <p className="kasten-auto-hint">{hint}</p>
        </>
      );
    }
    case "fill":
      return (
        <div className="kasten-auto-pair">
          <select className="ui-field" aria-label="What to fill in" value={step.what} onChange={(event) => onChange({ ...step, what: event.target.value as Report })}>
            {REPORTS.map((report) => (
              <option key={report.id} value={report.id}>
                {report.label}
              </option>
            ))}
          </select>
          <Segmented<Into>
            radio
            label="Where to"
            value={step.into}
            choices={[
              { value: "page", label: "On a page" },
              { value: "journal", label: "In the journal" },
            ]}
            onChange={(into) => onChange({ ...step, into })}
          />
        </div>
      );
  }
}

interface StepRowProps {
  step: Step;
  /** From 1, for the names of its buttons. */
  place: number;
  problem?: string;
  /** What a text may hold. */
  hint: string;
  onChange(step: Step): void;
  /** Null where it cannot go. */
  onUp: (() => void) | null;
  onDown: (() => void) | null;
  onRemove(): void;
  /** The fields of an agent, which are more than a line. */
  children?: ReactNode;
}

export function StepRow({ step, place, problem, hint, onChange, onUp, onDown, onRemove, children }: StepRowProps) {
  const id = useId();
  const name = STEP_NAMES[step.kind];
  return (
    <li className="kasten-auto-step" aria-label={`Step ${place}: ${name}`}>
      <header>
        <Icon name={STEP_ICONS[step.kind]} className="size-4" />
        <span>{name}</span>
        <span className="flex-1" />
        <span className="kasten-auto-step-actions">
          <IconButton size="sm" icon="chevron-up" label={`Move step ${place} up`} disabled={!onUp} onClick={() => onUp?.()} />
          <IconButton size="sm" icon="chevron-down" label={`Move step ${place} down`} disabled={!onDown} onClick={() => onDown?.()} />
          <IconButton size="sm" icon="close" label={`Remove step ${place}`} onClick={onRemove} />
        </span>
      </header>
      <div className="kasten-auto-step-fields">
        {step.kind === "ask" ? children : <Fields step={step} invalid={problem !== undefined} describedBy={problem ? id : undefined} hint={hint} onChange={onChange} />}
        <Problem id={id}>{problem}</Problem>
      </div>
    </li>
  );
}
