import { type JSX, useEffect, useRef, useState } from "react";

import { planOf } from "../../present/plan.ts";
import { TalkVoice } from "../../voice/talk-voice.ts";
import { VoiceLevel } from "../../voice/VoiceSwitch.tsx";
import { SOUND_FILES, type VoiceTakes, lengthText } from "../../voice/voice.ts";
import { runCommand } from "../commands/index.ts";
import { TextButton } from "../ui/Button.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import { useEditorValue } from "../useEditor.ts";
import { slideTitle } from "./slide-title.ts";
import type { DialogProps } from "./types.ts";
import "./dialogs.css";
import "./voice-dialog.css";

const said = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** How long a sound file is; 0 where the browser cannot tell. */
function lengthOf(file: Blob): Promise<number> {
  return new Promise((done) => {
    const url = URL.createObjectURL(file);
    const sound = new Audio(url);
    const give = (): void => {
      URL.revokeObjectURL(url);
      done(Number.isFinite(sound.duration) ? Math.round(sound.duration * 1000) : 0);
    };
    sound.addEventListener("loadedmetadata", give, { once: true });
    sound.addEventListener("error", give, { once: true });
  });
}

/** Your voice: what was said on each slide, to hear, to record again, to give a sound file, or to take away. */
export function VoiceDialog({ session, ui, onClose }: DialogProps): JSX.Element {
  const deck = useEditorValue(session, (state) => state.deck);
  const host = session.host.voice;
  const [takes, setTakes] = useState<VoiceTakes | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [recording, setRecording] = useState<{ slide: string; level: number } | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const recorder = useRef<TalkVoice | null>(null);
  const sound = useRef<HTMLAudioElement | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const picked = useRef<string | null>(null);
  const live = useRef(true);
  const id = deck.id;

  useEffect(() => {
    live.current = true;
    host?.list(id).then((found) => live.current && setTakes(found), (error: unknown) => setProblem(said(error)));
    return () => {
      live.current = false;
      sound.current?.pause();
      // Closed while it records: what was said is kept.
      void recorder.current?.end();
    };
  }, [host, id]);
  const slideNow = recording?.slide;
  useEffect(() => {
    if (slideNow === undefined) return;
    const timer = setInterval(() => setRecording((now) => now && { ...now, level: recorder.current?.now().level ?? 0 }), 100);
    return () => clearInterval(timer);
  }, [slideNow]);

  if (!host) return <Dialog title="Your voice" onClose={onClose}>{null}</Dialog>;
  const run = (work: Promise<VoiceTakes>): void => {
    setProblem(null);
    work.then((next) => live.current && setTakes(next), (error: unknown) => live.current && setProblem(said(error)));
  };
  const quiet = (): void => {
    sound.current?.pause();
    setPlaying(null);
  };
  const stop = async (): Promise<void> => {
    const was = recorder.current;
    recorder.current = null;
    await was?.end();
    if (!live.current) return;
    setRecording(null);
    setProblem(was?.now().problem ?? null);
    run(host.list(id));
  };
  const record = async (slide: string): Promise<void> => {
    quiet();
    setProblem(null);
    if (recorder.current) await stop();
    const made = new TalkVoice(host, id);
    recorder.current = made;
    made.at(slide, 0);
    await made.ask("on");
    if (!live.current || recorder.current !== made) return;
    if (made.now().on) return setRecording({ slide, level: 0 });
    recorder.current = null;
    setProblem(made.now().problem ?? null);
  };
  const play = async (slide: string): Promise<void> => {
    if (playing === slide) return quiet();
    quiet();
    try {
      const url = URL.createObjectURL(await host.sound(id, slide));
      const made = new Audio(url);
      sound.current = made;
      setPlaying(slide);
      const over = (): void => {
        URL.revokeObjectURL(url);
        setPlaying((now) => (now === slide ? null : now));
      };
      made.addEventListener("ended", over, { once: true });
      await made.play();
    } catch (error) {
      setPlaying(null);
      // Put away before it began: nothing to say.
      if (!(error instanceof DOMException && error.name === "AbortError")) setProblem(said(error));
    }
  };
  const give = async (file: File | undefined): Promise<void> => {
    const slide = picked.current;
    if (!file || slide === null) return;
    run(host.save(id, slide, file, { ms: await lengthOf(file) }));
  };

  const plan = planOf(deck);
  const slides = plan.columns.flatMap((column) => column.slides.slice(0, 1));
  return (
    <Dialog
      title="Your voice"
      width={620}
      onClose={onClose}
      footer={
        <>
          <TextButton onClick={onClose}>Close</TextButton>
          <TextButton
            primary
            onClick={() => {
              onClose();
              void runCommand("view.rehearse", { session, ui });
            }}
          >
            Rehearse and record
          </TextButton>
        </>
      }
    >
      <p className="ks-dg-note">Rehearse with “Record my voice” on, or record one slide here. The sounds stay in your vault. A deck exported as a web page can play them with the slides.</p>
      {problem ? (
        <p className="ks-dg-note" role="alert">
          {problem}
        </p>
      ) : null}
      <ul className="ks-vc-list" aria-label="Slides">
        {slides.map((slide) => {
          const take = takes?.[slide.id];
          const name = `slide ${plan.numbers.get(slide.id) ?? ""}`;
          return (
            <li key={slide.id} className="ks-vc-row">
              <span className="ks-vc-number">{plan.numbers.get(slide.id)}</span>
              <span className="ks-vc-title">{slideTitle(slide) || "Slide without a title"}</span>
              {recording?.slide === slide.id ? (
                <>
                  <VoiceLevel level={recording.level} />
                  <TextButton primary onClick={() => void stop()} aria-label={`Stop recording ${name}`}>
                    Stop
                  </TextButton>
                </>
              ) : (
                <>
                  <span className="ks-vc-length">{take ? (take.ms > 0 ? lengthText(take.ms) : "Sound") : ""}</span>
                  {take ? (
                    <TextButton onClick={() => void play(slide.id)} aria-label={`${playing === slide.id ? "Stop playing" : "Play"} ${name}`}>
                      {playing === slide.id ? "Stop" : "Play"}
                    </TextButton>
                  ) : null}
                  <TextButton onClick={() => void record(slide.id)} aria-label={`${take ? "Record again" : "Record"} ${name}`}>
                    {take ? "Record again" : "Record"}
                  </TextButton>
                  <TextButton
                    onClick={() => {
                      picked.current = slide.id;
                      picker.current?.click();
                    }}
                    aria-label={`Choose a sound file for ${name}`}
                  >
                    File…
                  </TextButton>
                  {take ? (
                    <TextButton onClick={() => run(host.remove(id, slide.id))} aria-label={`Remove the sound of ${name}`}>
                      Remove
                    </TextButton>
                  ) : null}
                </>
              )}
            </li>
          );
        })}
      </ul>
      <input
        ref={picker}
        type="file"
        accept={SOUND_FILES}
        hidden
        onChange={(event) => {
          void give(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
    </Dialog>
  );
}
