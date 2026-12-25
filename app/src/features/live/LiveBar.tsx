// The bar at the foot of an open page after something else changed it: who,
// how much, the way to what is out of view, and Show changes, Keep and Undo.

import "./live-bar.css";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from "react";

import { scrollMotion } from "../../lib/motion";
import { said } from "../../lib/said";
import type { VaultClient } from "../../lib/vault/types";
import { Button, IconButton } from "../../ui/Button";
import { ChangeSteps } from "../changes/ChangeSteps";
import { drawChanges, drawnChanges, showChange } from "../changes/draw";
import { blocksTouched, textChanges } from "../changes/text-changes";
import { isLeft } from "../pages/editor/leaving";
import type { PageEditorHandle } from "../pages/editor/page-handle";
import { agentMarksChanged } from "../review/agent-marked";
import { flushPath, passTyping } from "../workspace/page/open-page";
import type { PageSession } from "../workspace/page/page-session";
import type { BodyStore } from "../workspace/page/use-page-editor";
import { usePrefs } from "../workspace/prefs";
import { useWorkspace } from "../workspace/store";
import { putBack } from "./live-page";
import { useLive, without, type Step } from "./store";
import { cameWords, placesWords } from "./words";

/** How long after the last key the bar counts again. */
const COUNT_MS = 250;

/** The page's text, a moment after it was last changed. */
function useSettled(text: BodyStore): string {
  const now = useSyncExternalStore(text.subscribe, text.get);
  const [settled, setSettled] = useState(now);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(now), COUNT_MS);
    return () => clearTimeout(timer);
  }, [now]);
  return settled;
}

interface Out {
  above: HTMLElement[];
  below: HTMLElement[];
}
const NONE: Out = { above: [], below: [] };

/** The changed blocks that are out of view, looked at again as the page is scrolled. */
function useOutOfView(editor: RefObject<PageEditorHandle | null>, places: readonly number[]): Out {
  const [out, setOut] = useState(NONE);
  useEffect(() => {
    const blocks = editor.current?.blocksAt(places) ?? [];
    const scroller = blocks[0]?.closest<HTMLElement>(".kasten-page-main");
    if (!scroller) {
      setOut(NONE);
      return;
    }
    let frame = 0;
    const look = () => {
      frame = 0;
      const { top, bottom } = scroller.getBoundingClientRect();
      const found: Out = { above: [], below: [] };
      for (const block of blocks) {
        const at = block.getBoundingClientRect();
        if (at.bottom < top) found.above.push(block);
        else if (at.top > bottom) found.below.push(block);
      }
      setOut((was) => (was.above.length === found.above.length && was.below.length === found.below.length ? was : found));
    };
    const soon = () => void (frame ||= requestAnimationFrame(look));
    look();
    scroller.addEventListener("scroll", soon, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      scroller.removeEventListener("scroll", soon);
    };
  }, [editor, places]);
  return out;
}

const EMPTY: readonly Step[] = [];

export default function LiveBar({ client, session, editor, text }: { client: VaultClient; session: PageSession; editor: RefObject<PageEditorHandle | null>; text: BodyStore }) {
  const { path } = session;
  const came = useLive((s) => s.came[path]);
  const steps = came?.steps ?? EMPTY;
  const follow = usePrefs((s) => s.followEdits);
  const body = useSettled(text);
  const all = useMemo(() => textChanges(without(body, steps), body), [body, steps]);
  const places = useMemo(() => all.changes.flatMap((change) => change.parts.filter(({ after }) => after.to > after.from).map(({ afterBlocks }) => all.afterBlocks[afterBlocks.from]!.start)), [all]);
  const out = useOutOfView(editor, places);
  const [showing, setShowing] = useState(false);
  const [current, setCurrent] = useState(-1);

  useEffect(() => {
    const inside = editor.current?.inside();
    if (!showing || !inside) return;
    drawChanges(inside.view, inside.ctx, { all, shows: "after" });
    return () => {
      if (!isLeft(inside.view)) drawChanges(inside.view, inside.ctx, null);
    };
  }, [showing, all, editor]);

  const go = useCallback((block: HTMLElement | undefined) => block?.scrollIntoView({ block: "center", behavior: scrollMotion() }), []);
  // Following: each change that comes is gone to, but never away from someone who is writing.
  const seen = useRef(0);
  useEffect(() => {
    const more = steps.length > seen.current;
    seen.current = steps.length;
    if (more && follow && !editor.current?.focused()) go(out.below[0] ?? out.above.at(-1));
  }, [steps, follow, out, editor, go]);

  const step = (by: number) => {
    const inside = editor.current?.inside();
    const drawn = inside ? drawnChanges(inside.view) : [];
    if (!inside || drawn.length === 0) return;
    const next = (current + by + drawn.length) % drawn.length;
    setCurrent(next);
    showChange(inside.view, drawn[next]!.id);
  };
  const done = () => useLive.getState().clear(path);
  const keep = () => {
    done();
    if (came?.clients.length === 0) return;
    void flushPath(path)
      .then(() => client.acceptAgentMarks(path))
      .then(agentMarksChanged)
      .catch(said("Could not keep the changes", keep));
  };
  const undo = () => {
    passTyping(session);
    const now = session.text;
    const back = without(now, steps);
    if (!putBack(session, back)) return useWorkspace.getState().toast("Could not take the changes back", "failed");
    done();
    useWorkspace.getState().toast(`Took back what ${came && came.clients.length > 0 ? "was changed by the agent" : "was changed outside KastenFlow"}`, {
      label: "Put back",
      run: () => {
        passTyping(session);
        // What was typed since stays, as it does for the way there.
        return putBack(session, without(session.text, [{ before: now, after: back }]));
      },
    });
  };

  // Everything that came has been written over or taken back since: there is nothing to tell.
  const nothing = all.changes.length === 0;
  useEffect(() => {
    if (nothing && body === text.get()) useLive.getState().clear(path);
  }, [nothing, body, text, path]);
  if (!came || nothing) return null;
  return (
    <div className="kasten-live-bar" role="region" aria-label="Changes to this page">
      <span role="status" className="kasten-live-said">
        {cameWords(came.clients, blocksTouched(all.changes))}
      </span>
      {out.above.length > 0 && (
        <Button size="sm" tone="quiet" icon="chevron-up" onClick={() => go(out.above.at(-1))}>
          {placesWords(out.above.length, "above")}
        </Button>
      )}
      {out.below.length > 0 && (
        <Button size="sm" tone="quiet" icon="chevron-down" onClick={() => go(out.below[0])}>
          {placesWords(out.below.length, "below")}
        </Button>
      )}
      {showing && <ChangeSteps count={all.changes.length} current={current} onNext={() => step(1)} onPrevious={() => step(-1)} />}
      <Button size="sm" tone="quiet" aria-pressed={showing} onClick={() => (setCurrent(-1), setShowing(!showing))}>
        {showing ? "Hide changes" : "Show changes"}
      </Button>
      <Button size="sm" tone="quiet" onClick={undo}>
        Undo
      </Button>
      <Button size="sm" onClick={keep}>
        Keep
      </Button>
      <IconButton size="sm" icon="eye" label={follow ? "Stop following changes" : "Follow changes as they come"} active={follow} onClick={() => usePrefs.getState().set({ followEdits: !follow })} />
    </div>
  );
}
