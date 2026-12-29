// "Edit the code" of an animation: the package's editor in a dialog of the deck. This opens the file, saves what is typed as long as
// nobody else changed it, and says so when somebody did. A program nobody here has played waits for Play, also after it was changed.

import { editAnimation, readAnimation } from "@kasten-slides/animation/file";
import { AnimationEditor, type AnimationEditorHandle, type AnimationSave } from "@kasten-slides/animation/ui";
import type { AnimationTheme } from "@kasten-slides/animation";
import { type JSX, useEffect, useRef, useState } from "react";

import { clickSteps } from "../../../animation/use.ts";
import type { OpenedAnimation } from "../../animation-host.ts";
import type { DialogProps } from "../../dialogs/types.ts";
import { TextButton } from "../../ui/Button.tsx";
import { Dialog } from "../../ui/Dialog.tsx";
import { animationAt, followSteps, lookOn, patchSource, placeOf, why } from "../model.ts";
import { stopHere } from "../show-step.ts";
import "../panel/animation-panel.css";

/** A file being written: what it held when it was opened, and where its saving stands. Another file, or the other's words, is a new one. */
interface Desk {
  id: number;
  path: string;
  opened: OpenedAnimation;
  /** Of what is in the file now, as far as is known here. */
  hash: string;
  played: boolean;
  steps: number[];
  /** The last still and settings that could not be saved because the file had changed. */
  left?: AnimationSave;
  /** Nothing more is written: the person took the other one, or went on with a copy. */
  over?: boolean;
}

let desks = 0;
const deskOf = (path: string, opened: OpenedAnimation): Desk => ({ id: ++desks, path, opened, hash: opened.hash, played: opened.known, steps: clickSteps(readAnimation(opened.text).settings.steps) });

export function AnimationCodeDialog({ session, ui, onClose }: DialogProps): JSX.Element {
  const place = useRef(placeOf(ui)).current;
  const element = useRef(place && animationAt(session.state, place)).current;
  const animations = session.host.animations;
  const [desk, setDesk] = useState<Desk | null>(null);
  const [look, setLook] = useState<AnimationTheme | null>(null);
  /** The file as somebody else left it, while it is not decided what becomes of it. */
  const [other, setOther] = useState<OpenedAnimation | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const editor = useRef<AnimationEditorHandle>(null);
  const body = useRef<HTMLDivElement>(null);
  const writing = useRef<Promise<unknown>>(Promise.resolve());
  const conflict = useRef<OpenedAnimation | null>(null);
  /** Closing did not work once: the next time it closes whatever happens. */
  const warned = useRef(false);

  const found = (changed: OpenedAnimation | null): void => {
    conflict.current = changed;
    setOther(changed);
  };

  useEffect(() => {
    if (!animations || !element) return setProblem("It is not on the slide any more.");
    stopHere(element.id);
    let gone = false;
    const slide = session.deck.slides.find((s) => s.id === place?.slideId);
    Promise.all([animations.open(element.src), lookOn(session.deck.theme, slide)]).then(
      ([opened, theme]) => {
        if (gone) return;
        try {
          setDesk(deskOf(element.src, opened));
          setLook(theme);
        } catch (error) {
          setProblem(why(error));
        }
      },
      (error: unknown) => !gone && setProblem(why(error)),
    );
    return () => {
      gone = true;
    };
  }, []);

  // The dialog came before the field, and gave its button the keys: they go to the field as soon as it is there.
  useEffect(() => {
    const field = body.current?.querySelector("textarea");
    field?.focus();
    field?.setSelectionRange(0, 0);
  }, [desk?.id]);

  // Somebody else's change is seen when it happens, not only when the next save is refused.
  useEffect(() => {
    if (!desk || !animations?.watch) return;
    let gone = false;
    const stop = animations.watch((paths) => {
      if (!paths.includes(desk.path)) return;
      // A save of ours that is under way is waited for, so that it is not taken for somebody else's.
      void writing.current
        .catch(() => {
          // The save said so itself.
        })
        .then(() => animations.open(desk.path))
        .then(
          (now) => {
            if (!gone && !desk.over && now.hash !== desk.hash) found(now);
          },
          () => {
            // A file that is gone is said by the next save.
          },
        );
    });
    return () => {
      gone = true;
      stop();
    };
  }, [desk, animations]);

  /** Allows what was just written, and only that: the file is opened again, and what somebody else put there since is not allowed. */
  const allowMine = async (at: Pick<Desk, "path" | "hash">): Promise<void> => {
    if ((await animations?.open(at.path))?.hash === at.hash) await animations?.allow(at.path, at.hash);
  };

  const write = async (at: Desk, save: AnimationSave): Promise<void> => {
    if (at.over || !animations?.change) return;
    if (conflict.current) {
      at.left = save;
      throw new Error("The animation was changed elsewhere.");
    }
    try {
      at.hash = await animations.change(at.path, { ...save }, at.hash);
    } catch (error) {
      at.left = save;
      const now = await animations.open(at.path).catch(() => null);
      if (now && now.hash !== at.hash) found(now);
      else setProblem(`It could not be saved. ${why(error)}`);
      throw error;
    }
    delete at.left;
    setProblem(null);
    // It was running here before this change, so the changed program may run as well.
    if (at.played) await allowMine(at).catch((error: unknown) => setProblem(`It will ask for Play again. ${why(error)}`));
    const steps = save.settings?.["steps"];
    if (Array.isArray(steps)) {
      const now = clickSteps(steps as { auto?: boolean }[]);
      followSteps(session, at.path, at.steps, now);
      at.steps = now;
    }
  };
  const save = (at: Desk, change: AnimationSave): Promise<void> => {
    const done = write(at, change);
    writing.current = done;
    return done;
  };

  const takeOther = () => {
    if (!desk || !other) return;
    try {
      const next = deskOf(desk.path, other);
      desk.over = true;
      found(null);
      setDesk(next);
    } catch (error) {
      setProblem(why(error));
    }
  };

  /** What was typed here, as a file of its own. */
  const copyOfMine = async (at: Desk): Promise<string> => {
    if (!animations?.create) throw new Error("Animations cannot be kept here.");
    const code = editor.current?.code() ?? at.left?.code ?? readAnimation(at.opened.text).code;
    const title = `${readAnimation(at.opened.text).settings.title} (my version)`;
    const drawn = at.left?.code === code ? at.left : undefined;
    const text = editAnimation(at.opened.text, { code, ...(drawn?.still === undefined ? {} : { still: drawn.still }), settings: { ...drawn?.settings, title } });
    const path = await animations.create({ title, text });
    if (at.played) await allowMine({ path, hash: (await animations.open(path)).hash });
    return path;
  };

  const keepMine = async () => {
    if (!desk || !place || !animations) return;
    try {
      const path = await copyOfMine(desk);
      const next = deskOf(path, await animations.open(path));
      desk.over = true;
      if (animationAt(session.state, place)) patchSource(session, place, path);
      found(null);
      setProblem(null);
      setDesk(next);
    } catch (error) {
      setProblem(`The copy could not be made. ${why(error)}`);
    }
  };

  const close = async () => {
    if (!desk || warned.current) return onClose();
    try {
      if (!conflict.current) await editor.current?.flush();
      // A save that was refused has found the other one by now.
    } catch {
      if (!conflict.current) {
        warned.current = true;
        return;
      }
    }
    if (conflict.current && (editor.current?.unsaved() || desk.left)) {
      try {
        await copyOfMine(desk);
        desk.over = true;
        session.host.notify?.("The animation was changed elsewhere. What you wrote is kept as a copy.");
      } catch (error) {
        setProblem(`What you wrote could not be kept. ${why(error)}`);
        warned.current = true;
        return;
      }
    }
    onClose();
  };

  return (
    <Dialog
      title={desk ? readAnimation(desk.opened.text).settings.title : "Animation"}
      width={1120}
      onClose={() => void close()}
      footer={<TextButton onClick={() => void close()}>{warned.current ? "Close without saving" : "Done"}</TextButton>}
    >
      {other ? (
        <p className="ks-an-changed" role="alert">
          <span>This animation was changed elsewhere meanwhile.</span>
          <TextButton onClick={takeOther}>Take the other</TextButton>
          {animations?.create ? <TextButton onClick={() => void keepMine()}>Keep mine as a copy</TextButton> : null}
        </p>
      ) : null}
      {problem ? (
        <p className="ks-sp-hint is-error" role="alert">
          {problem}
        </p>
      ) : null}
      <div ref={body} className="ks-an-code">
        {desk && look && element ? (
          <AnimationEditor
            key={desk.id}
            ref={editor}
            file={desk.opened.text}
            // The file is written here, not this slide: its still shows the file's own values, and so does the picture.
            inputs={desk.opened.inputs}
            theme={look}
            known={desk.played}
            onAllow={() => {
              desk.played = true;
              void animations?.allow(desk.path, desk.hash).catch((error: unknown) => setProblem(why(error)));
            }}
            onSave={(change) => save(desk, change)}
          />
        ) : null}
      </div>
    </Dialog>
  );
}
