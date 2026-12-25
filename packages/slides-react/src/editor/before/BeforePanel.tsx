import { type JSX, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import type { EditorSession } from "../session/session.ts";
import type { EditorUi } from "../ui-state.ts";
import { TextButton } from "../ui/Button.tsx";
import { Icon } from "../ui/Icon.tsx";
import { useEditorValue } from "../useEditor.ts";
import { KindRow } from "./KindRow.tsx";
import { type Finding, rowsOf } from "./kinds.ts";
import { type BeforeList, beforeOf } from "./list.ts";
import { topOf } from "./rules.ts";
import "./before.css";

/** Placeholders only for a look that takes a moment. */
const SOON_MS = 200;

function useLate(waiting: boolean): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setLate(true), SOON_MS);
    return () => {
      clearTimeout(timer);
      setLate(false);
    };
  }, [waiting]);
  return waiting && late;
}

/** Goes to what was found on one slide, with the things selected, or to the master for what is in the theme. */
export function showFindings(session: EditorSession, ui: EditorUi, findings: readonly Finding[]): void {
  const slide = session.deck.slides.find((one) => one.id === findings[0]?.slide);
  if (!slide) return ui.openDialog("master");
  ui.setView("edit");
  session.goTo(slide.id);
  const tops = findings.flatMap((finding) => (finding.element ? (topOf(slide, finding.element)?.id ?? []) : []));
  if (session.state.inside.length > 0) session.leaveGroups();
  session.select([...new Set(tops)]);
}

/**
 * What stands between the deck and a talk, one row for each kind, true at every moment while it is open. A row unfolds to the slides it is
 * about, each with a way to see it, to put it right where that is safe, and to leave it as it is.
 */
export function BeforePanel({ session, ui, list: given }: { session: EditorSession; ui: EditorUi; list?: BeforeList }): JSX.Element {
  const list = useMemo(() => given ?? beforeOf(session), [given, session]);
  const now = useSyncExternalStore(list.subscribe, list.getSnapshot, list.getSnapshot);
  const slides = useEditorValue(session, (state) => state.deck.slides);
  const root = useRef<HTMLDivElement>(null);
  // Closed or in a hidden tab, nobody looks and nothing is worked out.
  useEffect(() => list.retain(), [list]);
  const late = useLate(!now.looked);

  // A row that is put right goes, and the focus with it: the keys stay in the panel.
  const acted = useRef(false);
  useLayoutEffect(() => {
    if (!acted.current || (document.activeElement && document.activeElement !== document.body)) return;
    acted.current = false;
    root.current?.focus({ preventScroll: true });
  });
  const act = (run: () => void): void => {
    acted.current = true;
    run();
  };

  const rows = rowsOf(now.findings);
  const wrong = rows.filter((row) => row.state !== "ok");
  const ready = now.looked && wrong.length === 0;
  const nothingShown = now.looked && now.time === null;
  const present = ui.actions.present;
  const summary = nothingShown ? "Every slide is hidden" : ready ? "Ready to present" : wrong.length > 0 ? `${wrong.length} ${wrong.length === 1 ? "thing" : "things"} to look at` : late ? "Looking over the slides…" : "";

  return (
    <div ref={root} className="ks-bp" tabIndex={-1} onPointerEnter={() => list.refresh()} onFocus={() => list.refresh()}>
      <div className="ks-bp-head">
        {ready && !nothingShown ? (
          <span className="ks-bp-state is-ok">
            <Icon name="circle-check" size={16} />
          </span>
        ) : null}
        <p className="ks-bp-summary" role="status">
          {summary}
        </p>
        {ready && !nothingShown && present ? (
          <TextButton primary onClick={() => present("start")}>
            Present
          </TextButton>
        ) : null}
      </div>
      {wrong.length > 0 ? (
        <ul className="ks-bp-rows">
          {(now.looked ? rows : wrong).map((row) => (
            <KindRow
              key={row.kind}
              row={row}
              slides={slides}
              fixable={now.fixable}
              onShow={(findings) => showFindings(session, ui, findings)}
              onFix={(findings) => act(() => void list.fix(findings))}
              onLeave={(findings) => act(() => list.leave(findings))}
              onDescribe={(finding, words) =>
                act(() => {
                  if (!finding.slide || !finding.element) return;
                  if (words === null) session.access.markDecorative(finding.slide, [finding.element]);
                  else session.access.describe(finding.slide, finding.element, words);
                })
              }
            />
          ))}
        </ul>
      ) : null}
      {now.time ? (
        <p className="ks-bp-line">
          <Icon name="clock" size={16} />
          <span>{now.time}</span>
        </p>
      ) : null}
      {now.web.waiting > 0 || now.web.looking ? (
        <p className="ks-bp-line">
          <Icon name="globe" size={16} />
          <span>{now.web.looking ? "Looking at the web addresses…" : `${now.web.waiting} web ${now.web.waiting === 1 ? "address" : "addresses"} not looked at`}</span>
          <button type="button" className="ks-btn ks-bp-word" disabled={now.web.looking} onClick={() => void list.lookAtWeb()}>
            Look
          </button>
        </p>
      ) : null}
      {now.left > 0 ? (
        <p className="ks-bp-line">
          <Icon name="eye" size={16} />
          <span>{now.left} left as {now.left === 1 ? "it is" : "they are"}</span>
          <button type="button" className="ks-btn ks-bp-word" onClick={() => act(() => list.showLeft())}>
            Show again
          </button>
        </p>
      ) : null}
      {now.estimated ? <p className="ks-bp-line">The size of words is a guess: this page could not measure them.</p> : null}
    </div>
  );
}
