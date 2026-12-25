import { AnimationView, type StageState } from "@kasten-slides/animation";
import { type AnimationFile, readAnimation } from "@kasten-slides/animation/file";
import type { AnimationTheme } from "@kasten-slides/animation";
import { type JSX, useEffect, useRef, useState } from "react";

import { animationsIn } from "../../animation/use.ts";
import { lookOn } from "../animation/model.ts";
import type { EditorSession } from "../session/session.ts";
import { TextButton } from "../ui/Button.tsx";

interface Shown {
  hash: string;
  path: string;
  file: AnimationFile;
  inputs: Record<string, string>;
  theme: AnimationTheme;
}

/** A moment to look at the end before the next one comes. */
const REST_MS = 900;

/**
 * The animations this computer has not met, one after another in a small view. Each waits for its own click on Play: that click is what
 * allows the program from then on, so nothing here ever starts one by itself.
 */
export function PlayOnce({ session, paths, onPlayed, onDone }: { session: EditorSession; paths: readonly string[]; onPlayed(path: string): void; onDone(): void }): JSX.Element {
  const [at, setAt] = useState(0);
  const [shown, setShown] = useState<Shown | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [ended, setEnded] = useState(false);
  const path = paths[at];
  const last = at >= paths.length - 1;
  const box = useRef<HTMLElement>(null);

  useEffect(() => {
    if (path === undefined) return;
    let gone = false;
    setShown(null);
    setFailed(null);
    setEnded(false);
    const slide = session.deck.slides.find((one) => animationsIn(one.elements).some((element) => element.src === path));
    void Promise.all([session.host.animations?.open(path), lookOn(session.deck.theme, slide)]).then(
      ([opened, theme]) => {
        if (gone || !opened) return;
        try {
          setShown({ path, hash: opened.hash, file: readAnimation(opened.text), inputs: opened.inputs, theme });
        } catch (error) {
          setFailed(error instanceof Error ? error.message : String(error));
        }
      },
      (error: unknown) => !gone && setFailed(error instanceof Error ? error.message : String(error)),
    );
    return () => {
      gone = true;
    };
  }, [session, path]);

  const next = (): void => (last ? onDone() : setAt(at + 1));
  const go = useRef(next);
  go.current = next;
  // Played to its end: the next one comes by itself, and waits for its own click.
  useEffect(() => {
    if (!ended || last) return;
    const timer = setTimeout(() => go.current(), REST_MS);
    return () => clearTimeout(timer);
  }, [ended, last]);
  // Play has the keys when a new one comes, so that Enter goes through all of them.
  useEffect(() => {
    if (shown) box.current?.querySelector<HTMLElement>(".ka-start")?.focus();
  }, [shown]);

  const allow = (of: string, hash: string): void => {
    void session.host.animations?.allow(of, hash).then(
      () => onPlayed(of),
      () => session.host.notify?.("This animation could not be kept as played. It will ask again.", "failed"),
    );
  };
  const follow = ({ phase, player }: StageState): void => {
    if (phase === "live" && player && !player.playing && !player.endless && player.resting && player.step === player.steps.length - 1) setEnded(true);
    else setEnded(false);
  };

  return (
    <section ref={box} className="ks-pf-play" aria-label="Play the animations once">
      <p className="ks-pf-play-name">
        <span>{shown?.file.settings.title ?? ""}</span>
        {paths.length > 1 ? <span className="ks-pf-play-count">{`${at + 1} of ${paths.length}`}</span> : null}
      </p>
      <div className="ks-pf-play-view">
        {failed ? (
          <p className="ks-pf-note" role="alert">
            It cannot be shown. {failed}
          </p>
        ) : shown && shown.path === path ? (
          <AnimationView key={shown.path} file={shown.file} inputs={shown.inputs} theme={shown.theme} trusted={false} auto={false} onTrust={() => allow(shown.path, shown.hash)} onState={follow} />
        ) : null}
      </div>
      <div className="ks-pf-play-foot">
        {last ? null : <TextButton onClick={onDone}>Stop</TextButton>}
        <TextButton onClick={next}>{last ? "Done" : "Next"}</TextButton>
      </div>
    </section>
  );
}
