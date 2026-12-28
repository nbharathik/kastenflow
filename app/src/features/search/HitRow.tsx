// One row of what was found: a page with its title lit, a sentence of it, or
// how many more it has.

import { memo, useEffect, useRef } from "react";

import { nearDay } from "../../lib/dates";
import { plainMarks } from "../../lib/plain-marks";
import type { Span } from "../../lib/vault/search-types";
import { IconOrEmoji } from "../../ui/IconOrEmoji";
import { Row } from "../../ui/Row";
import { RowMore } from "../../ui/RowMore";
import { rowDates } from "../library/filters";
import { iconOf, titleOf } from "../workspace/names";
import { useWorkspace } from "../workspace/store";
import { noteAt } from "../workspace/tree";
import { whereOf } from "../workspace/where";
import type { Passages } from "./passages";
import { litParts, trimmed, type Hit } from "./rows";

function Lit({ text, marks }: { text: string; marks: readonly Span[] }) {
  return litParts(text, marks).map((part, i) => (part.lit ? <mark key={i}>{part.text}</mark> : part.text));
}

export const HitRow = memo(function HitRow({ hit, today, watch }: { hit: Hit; today: string; watch: Passages["watch"] }) {
  if (hit.kind === "page") return <PageRow hit={hit} today={today} watch={watch} />;
  if (hit.kind === "text") {
    const plain = plainMarks(hit.passage.text, hit.passage.marks);
    const { text, marks } = trimmed(plain.text, plain.marks);
    return (
      <Row id={hit.id} title={plain.text} className="kasten-search-text" facts={hit.passage.heading ?? undefined}>
        <Lit text={text} marks={marks} />
      </Row>
    );
  }
  const title = hit.more === 0 ? "Show fewer" : `${hit.more}${hit.most ? "+" : ""} more in this page`;
  return <Row id={hit.id} title={title} className="kasten-search-text is-more" />;
});

function PageRow({ hit, today, watch }: { hit: Extract<Hit, { kind: "page" }>; today: string; watch: Passages["watch"] }) {
  const { found } = hit;
  const notes = useWorkspace((s) => s.notes);
  const note = noteAt(notes, found.path);
  const title = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (title.current) return watch(title.current, found.path);
  }, [watch, found.path]);
  // A journal day is shown by its date, which the marks of its file's title do not fit.
  const shown = note ? titleOf(note) : found.title;
  const marks = shown === found.title ? found.titleMarks : [];
  const facts = note ? [note.kind === "project" ? "Project" : whereOf(note, notes), nearDay(rowDates(note).updatedDay, today)] : undefined;
  return (
    <Row id={hit.id} title={shown} className="kasten-search-page" mark={<IconOrEmoji icon={iconOf(note ?? { icon: found.icon, kind: found.kind })} />} facts={facts} actions={<RowMore id={hit.id} title={shown} />}>
      <span ref={title}>
        <Lit text={shown} marks={marks} />
      </span>
    </Row>
  );
}
