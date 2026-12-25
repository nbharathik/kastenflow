import type { Slide } from "@kasten-slides/wasm";
import { type JSX, useId, useState } from "react";

import { slideTitle } from "../dialogs/slide-title.ts";
import { Icon, type IconName } from "../ui/Icon.tsx";
import { type Finding, type Row, type State, bySlide } from "./kinds.ts";

const ICONS: Readonly<Record<State, { icon: IconName; name: string }>> = {
  ok: { icon: "circle-check", name: "All well" },
  amber: { icon: "triangle-alert", name: "Worth a look" },
  red: { icon: "circle-x", name: "Will be seen" },
};

/** A kind found on hundreds of slides is drawn this many at a time. */
const AT_FIRST = 30;

interface Doing {
  onShow(findings: readonly Finding[]): void;
  onFix(findings: readonly Finding[]): void;
  onLeave(findings: readonly Finding[]): void;
  /** `null` says that the picture is only decoration. */
  onDescribe(finding: Finding, words: string | null): void;
}

export interface KindRowProps extends Doing {
  row: Row;
  slides: readonly Slide[];
  fixable: ReadonlySet<string>;
}

function StateIcon({ state }: { state: State }): JSX.Element {
  const { icon, name } = ICONS[state];
  return (
    <span className={`ks-bp-state is-${state}`} role="img" aria-label={name}>
      <Icon name={icon} size={16} />
    </span>
  );
}

/** Words for a picture, written where it was found missing. Enter keeps them, Escape goes back. */
function Describe({ name, onDone }: { name: string; onDone(words: string | null | undefined): void }): JSX.Element {
  const [words, setWords] = useState("");
  return (
    <span className="ks-bp-describe">
      <input
        className="ks-bp-input"
        // The field was asked for with a press of Fix: it is where the words go.
        ref={(field) => field?.focus()}
        aria-label={`Description of ${name}`}
        placeholder="What does it show?"
        value={words}
        onChange={(event) => setWords(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== "Escape") return;
          // The panel gives the keys back to the slide on these; here they are the field's.
          event.stopPropagation();
          event.preventDefault();
          if (event.key === "Escape") onDone(undefined);
          else if (words.trim() !== "") onDone(words.trim());
        }}
      />
      <button type="button" className="ks-btn ks-bp-word" disabled={words.trim() === ""} onClick={() => onDone(words.trim())}>
        Save
      </button>
      <button type="button" className="ks-btn ks-bp-word" onClick={() => onDone(null)}>
        Only decoration
      </button>
    </span>
  );
}

/** Each name once, with how often it came: two empty boxes are "Text box (2)". */
const named = (names: readonly string[]): string[] => [...new Set(names)].map((name) => {
  const count = names.filter((one) => one === name).length;
  return count > 1 ? `${name} (${count})` : name;
});

/** What was found on one slide, in one line; what is done there is done to all of it, as one step. */
function Line({ findings, slides, fixable, onShow, onFix, onLeave, onDescribe }: Doing & { findings: readonly Finding[]; slides: readonly Slide[]; fixable: ReadonlySet<string> }): JSX.Element | null {
  const [writing, setWriting] = useState(false);
  const first = findings[0];
  if (!first) return null;
  const at = slides.findIndex((slide) => slide.id === first.slide);
  const slide = slides[at];
  const title = slide ? slideTitle(slide) : "On every slide";
  const place = slide ? `slide ${at + 1}` : "the theme";
  const details = named(findings.map((finding) => finding.detail).filter((one) => one !== ""));
  const where = [place, ...details].join(", ");
  const fixes = findings.filter((finding) => fixable.has(finding.key));
  // Pictures are described one after the other: the next of them is in the line when the first has its words.
  const describes = first.kind === "description";
  // On a slide without a title the first words stand for it: they are not said twice.
  const detail = details.length === 1 && title.startsWith((details[0] ?? "").replace(/…$/, "")) ? "" : details.join(", ");
  return (
    <li className="ks-bp-item">
      <span className="ks-bp-where" title={title}>
        <span className="ks-bp-number">{slide ? at + 1 : ""}</span>
        <span className="ks-bp-title">{title}</span>
      </span>
      {writing ? (
        <Describe
          name={[place, first.detail].filter((one) => one !== "").join(", ")}
          onDone={(words) => {
            setWriting(false);
            if (words !== undefined) onDescribe(first, words);
          }}
        />
      ) : (
        <span className="ks-bp-second">
          <span className="ks-bp-detail" title={detail}>
            {detail}
          </span>
          <span className="ks-bp-actions">
            <button type="button" className="ks-btn ks-bp-word" aria-label={`Show ${where}`} onClick={() => onShow(findings)}>
              Show
            </button>
            {fixes.length > 0 || describes ? (
              <button
                type="button"
                className="ks-btn ks-bp-word"
                aria-label={`Fix ${where}`}
                onClick={() => {
                  if (!describes) return onFix(fixes);
                  // With several pictures the one the words are for is the one selected.
                  if (findings.length > 1) onShow([first]);
                  setWriting(true);
                }}
              >
                Fix
              </button>
            ) : null}
            <button type="button" className="ks-btn ks-bp-word" aria-label={`Leave ${where} as it is`} onClick={() => onLeave(findings)}>
              Leave it
            </button>
          </span>
        </span>
      )}
    </li>
  );
}

/** One kind: how it stands in a line, and unfolded the slides it was found on. A kind with nothing found is only its line. */
export function KindRow({ row, slides, fixable, ...doing }: KindRowProps): JSX.Element {
  const [open, setOpen] = useState(false);
  const [most, setMost] = useState(AT_FIRST);
  const body = useId();
  if (row.state === "ok") {
    return (
      <li className="ks-bp-row is-ok" data-kind={row.kind}>
        <StateIcon state="ok" />
        <span>{row.words}</span>
      </li>
    );
  }
  const fixes = row.findings.filter((finding) => fixable.has(finding.key));
  const lines = bySlide(row.findings);
  return (
    <li data-kind={row.kind}>
      <button type="button" className="ks-btn ks-bp-row" aria-expanded={open} aria-controls={body} onClick={() => setOpen(!open)}>
        <StateIcon state={row.state} />
        <span>{row.words}</span>
        <Icon name={open ? "chevron-down" : "chevron-right"} size={14} />
      </button>
      {open ? (
        <div id={body} className="ks-bp-open">
          {fixes.length > 1 && lines.length > 1 ? (
            <button type="button" className="ks-btn ks-bp-word" onClick={() => doing.onFix(fixes)}>
              {fixes.length === row.findings.length ? "Fix all" : "Fix what is safe"}
            </button>
          ) : null}
          <ul>
            {lines.slice(0, most).map((line) => (
              <Line key={line[0]?.slide ?? ""} findings={line} slides={slides} fixable={fixable} {...doing} />
            ))}
          </ul>
          {lines.length > most ? (
            <button type="button" className="ks-btn ks-bp-word" onClick={() => setMost(most + AT_FIRST * 2)}>
              Show more
            </button>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
