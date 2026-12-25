import { type JSX, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { hasAnimations } from "../../animation/use.ts";
import type { DialogProps } from "../dialogs/types.ts";
import { TextButton } from "../ui/Button.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import { useEditorValue } from "../useEditor.ts";
import { askOf, dropAsk } from "./gate.ts";
import { PreflightPanel } from "./PreflightPanel.tsx";
import { runPreflight } from "./preflight.ts";
import { type Later, NOTHING_LATER, withLater } from "./later.ts";
import type { PreflightIssue, PreflightReport } from "./types.ts";

/** Playing and trying out animations: loaded for a talk that has some. */
const AnimationChecks = lazy(() => import("./AnimationChecks.tsx").then((module) => ({ default: module.AnimationChecks })));

/**
 * What the check found before an export or a presentation, with the way to go on anyway. Before an export it opens only when the check
 * found something (`asksFirst`), before a talk when the person asked for it (`checkShow`), even while the check still goes on. Show goes to
 * the slide and selects the element, which also leaves the export or the talk for later.
 */
export function PreflightDialog({ session, ui, onClose }: DialogProps): JSX.Element {
  // The question is kept by this dialog while it is open, and forgotten by the window when it closes.
  const [ask] = useState(() => askOf(ui));
  const deck = useEditorValue(session, (state) => state.deck);
  const [report, setReport] = useState<PreflightReport | null>(!ask || ask.report instanceof Promise ? null : ask.report);
  const [checking, setChecking] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  // What is found, played or put right while the dialog is open.
  const [later, setLater] = useState<Later>(NOTHING_LATER);
  const shown = useMemo(() => (report ? withLater(report, later) : null), [report, later]);
  const live = useRef(true);
  /** Shows that a check goes on, and then what it found, or why it could not be made. */
  const follow = useCallback((check: Promise<PreflightReport>): void => {
    setChecking(true);
    setFailed(null);
    void check
      .then(
        (found) => live.current && setReport(found),
        (error: unknown) => live.current && setFailed(error instanceof Error ? error.message : String(error)),
      )
      .finally(() => live.current && setChecking(false));
  }, []);
  useEffect(() => {
    live.current = true;
    if (ask?.report instanceof Promise) follow(ask.report);
    return () => {
      live.current = false;
      dropAsk(ui);
    };
  }, [ui, ask, follow]);

  if (!ask) {
    return (
      <Dialog title="Before you go on" width={560} onClose={onClose} footer={<TextButton onClick={onClose}>Close</TextButton>}>
        <p className="ks-pf-note">There is nothing to check.</p>
      </Dialog>
    );
  }

  const show = (issue: PreflightIssue): void => {
    if (issue.slide) session.goTo(issue.slide);
    if (issue.slide && issue.element) session.select([issue.element]);
    onClose();
  };
  const takeSteps = async (issue: PreflightIssue): Promise<void> => {
    const { takeNewSteps } = await import("./animations.ts");
    if (await takeNewSteps(session, issue)) setLater((now) => ({ ...now, settled: [...now.settled, issue.id] }));
    else session.host.notify?.("The new steps could not be read from the animation.", "failed");
  };
  const go = (): void => {
    const proceed = ask.proceed;
    onClose();
    proceed();
  };
  const title = ask.verb === "Present" ? "Before you present" : "Before you export";
  const found = shown !== null && shown.errors.length + shown.warnings.length > 0;
  return (
    <Dialog
      title={title}
      width={640}
      onClose={onClose}
      footer={
        <>
          <TextButton onClick={onClose}>Cancel</TextButton>
          <TextButton primary onClick={go} data-autofocus="">
            {found ? `${ask.verb} anyway` : ask.verb}
          </TextButton>
        </>
      }
    >
      <PreflightPanel
        deck={deck}
        report={shown}
        checking={checking}
        failed={failed}
        onShow={show}
        onCheckWeb={() => follow(runPreflight(session, session.host, ask.format, { network: true, animations: true }))}
        actionOf={(issue) => (issue.rule === "animation-steps" ? <TextButton className="ks-pf-do" onClick={() => void takeSteps(issue)}>Take the new steps</TextButton> : null)}
      />
      {ask.format === "present" && report && !checking && session.host.animations && hasAnimations(deck.slides) ? (
        <Suspense fallback={null}>
          <AnimationChecks session={session} report={report} later={later} onLater={setLater} />
        </Suspense>
      ) : null}
    </Dialog>
  );
}
