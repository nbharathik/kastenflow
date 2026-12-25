// The canvas's side of an animation that plays in its place: whether one does, and what the slide's renderer draws it with. The player is
// loaded with the first one, and the playing ends when its slide, its element or its selection goes.

import { type ComponentType, createElement, useEffect, useMemo, useState } from "react";

import { isAnimation } from "../../../animation/use.ts";
import type { LivePictureProps } from "../../../render/live-picture.ts";
import { findElement } from "../../session/scope.ts";
import type { EditorSession } from "../../session/session.ts";
import { useEditorValue } from "../../useEditor.ts";
import { stopHere, usePlaying } from "../show-step.ts";

type Player = typeof import("./PlayingPicture.tsx").PlayingPicture;

/** `Live` is for the slide's renderer (`LivePicture`); while `playing`, the frame and the bars over the selection step aside. */
export function usePlayInPlace(session: EditorSession): { playing: boolean; Live: ComponentType<LivePictureProps> | null } {
  const asked = usePlaying();
  const holds = useEditorValue(session, (state) => {
    if (!asked || state.tool !== "select" || (asked.slideId !== "" && asked.slideId !== state.slideId)) return false;
    const slide = state.deck.slides.find((one) => one.id === state.slideId);
    return slide !== undefined && isAnimation(findElement(slide.elements, asked.elementId)) && state.selection.length === 1 && state.selection[0] === asked.elementId;
  });
  const [player, setPlayer] = useState<{ Player: Player } | null>(null);
  useEffect(() => {
    if (asked && !holds) stopHere();
  }, [asked, holds]);
  useEffect(() => stopHere, []);
  const wanted = holds && player === null;
  useEffect(() => {
    if (!wanted) return;
    let gone = false;
    import("./PlayingPicture.tsx").then(
      (module) => !gone && setPlayer({ Player: module.PlayingPicture }),
      () => {
        if (gone) return;
        stopHere();
        session.host.notify?.("The animation could not be played.", "failed");
      },
    );
    return () => {
      gone = true;
    };
  }, [wanted, session]);
  const Live = useMemo(() => (player ? (props: LivePictureProps) => createElement(player.Player, { ...props, session }) : null), [player, session]);
  return { playing: holds && player !== null, Live: holds ? Live : null };
}
