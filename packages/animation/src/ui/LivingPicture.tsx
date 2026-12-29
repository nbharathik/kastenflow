// The living picture of a program that is being written. When the program changes the new one is built under the old one and takes its
// place, at the moment where the old one stood, only when it can be seen: nothing goes blank between, and a program that does not run
// leaves the last one that did.

import { type CSSProperties, type Ref, useEffect, useImperativeHandle, useRef, useState } from "react";

import { AnimationView } from "../AnimationView";
import type { AnimationFile } from "../file";
import type { Fault, PlayerOptions } from "../player";
import type { Stage, StageState } from "../stage";
import type { AnimationTheme } from "../theme";

export interface LivingPictureHandle {
  /** Shows how a step ends. */
  showStep(step: number): void;
}
export interface LivingPictureProps {
  /** A new object is a new program to run. */
  file: AnimationFile;
  inputs?: Record<string, unknown>;
  theme?: AnimationTheme;
  /** Whether it may start by itself; otherwise it waits for Play, and `onAllow` hears of it. */
  known: boolean;
  onAllow(): void;
  /** This program is seen and runs. */
  onLive(file: AnimationFile): void;
  /** This one does not run, or stopped. */
  onFault(file: AnimationFile, fault: Fault): void;
  onStep(step: number, names: string[]): void;
  ref?: Ref<LivingPictureHandle>;
}

interface Layer {
  id: number;
  file: AnimationFile;
  known: boolean;
  start: PlayerOptions["start"];
}

export function LivingPicture(props: LivingPictureProps) {
  const { file, inputs, theme, ref } = props;
  const count = useRef(0);
  const [layers, setLayers] = useState<Layer[]>(() => [{ id: 0, file, known: props.known, start: undefined }]);
  /** The layer that is seen. */
  const [front, setFront] = useState(0);
  const stages = useRef(new Map<number, Stage>());
  const lives = useRef(new Set<number>());
  const latest = useRef({ ...props, front });
  latest.current = { ...props, front };
  const told = useRef("");

  useEffect(() => {
    const now = layers[layers.length - 1]!;
    if (now.file === file) return;
    const player = stages.current.get(front)?.state.player;
    const start = player ? { at: { step: player.step, time: player.time, carried: player.carried }, play: player.playing } : undefined;
    const next: Layer = { id: ++count.current, file, known: latest.current.known, start };
    // One that is still being built is overtaken.
    setLayers((all) => [...all.filter((layer) => layer.id === front), next]);
  }, [file]);

  useImperativeHandle(ref, () => ({ showStep: (step) => stages.current.get(latest.current.front)?.goTo(step, 0, { end: true, play: false }) }), []);

  const tell = (layer: Layer, state: StageState) => {
    const { player, phase } = state;
    if (phase === "live" && player) {
      if (!lives.current.has(layer.id)) {
        lives.current.add(layer.id);
        setFront(layer.id);
        setLayers((all) => all.filter((other) => other.id >= layer.id));
        latest.current.onLive(layer.file);
      }
      const names = player.steps.map((step) => step.name);
      const word = `${layer.id}|${player.step}|${names.join("|")}`;
      if (word === told.current) return;
      told.current = word;
      latest.current.onStep(player.step, names);
    } else if (phase === "failed") {
      lives.current.delete(layer.id);
      if (layer.id !== latest.current.front) setLayers((all) => all.filter((other) => other.id !== layer.id));
      latest.current.onFault(layer.file, player?.fault ?? { kind: "program", line: null, message: "It does not run." });
    }
  };

  // A deck's animation stands on the deck's paper, whatever the colours of the window are.
  return (
    <div className="kae-living" style={{ "--kae-behind": theme?.background } as CSSProperties}>
      {layers.map((layer) => (
        <div key={layer.id} className="kae-layer" data-front={layer.id === front || undefined} inert={layer.id !== front}>
          <AnimationView
            ref={(stage: Stage | null) => {
              if (stage) stages.current.set(layer.id, stage);
              else stages.current.delete(layer.id);
            }}
            file={layer.file}
            inputs={inputs}
            theme={theme}
            trusted={layer.known}
            onTrust={() => latest.current.onAllow()}
            auto
            start={layer.start}
            onState={(state) => tell(layer, state)}
          />
        </div>
      ))}
    </div>
  );
}
