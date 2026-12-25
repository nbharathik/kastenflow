// A text box that "shrinks text on overflow": the words of `TextBlock`, set
// smaller by the scale the page says makes them fit. Every other box is a
// plain `TextBlock`, which is all the lint's measuring (drawn to a string)
// and a page with no layout ever need.

import type { JSX } from "react";
import { useCallback, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { boxOf } from "./box-style.ts";
import { measureRemembered, onFontsLoaded, shrinkSteps } from "./fit.ts";
import type { FitPeers } from "./fit-peers.ts";
import { TextBlock, type TextBlockProps } from "./TextBlock.tsx";
import { textStyleOf } from "./text-style.ts";

/** The texts of the slide that this one is set as large as: what they all need, and the name of the group. */
export interface Peers {
  peers: FitPeers;
  group: string;
}

export interface FittedProps extends TextBlockProps {
  with?: Peers | undefined;
}

const alone = (): (() => void) => () => {};

function Shrunk({ with: together, ...props }: FittedProps): JSX.Element {
  const { theme, text, baseStyle, width, height, insets, valign, fields, emptyPrompt } = props;
  const box = useRef<HTMLDivElement>(null);
  const [own, setOwn] = useState(1);
  const [fonts, setFonts] = useState(0);
  const spacing = boxOf(text, { insets, valign }).insets;
  // Everything the layout depends on, and nothing else, so that a box drawn again is not measured again.
  const key = useMemo(
    () => JSON.stringify([text, baseStyle, theme.fonts, theme.textStyles, width, height, spacing, fields ?? null, emptyPrompt ?? null]),
    [text, baseStyle, theme.fonts, theme.textStyles, width, height, spacing.left, spacing.top, spacing.right, spacing.bottom, fields, emptyPrompt],
  );

  useLayoutEffect(() => onFontsLoaded(() => setFonts((n) => n + 1)), []);

  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const find = (): boolean => {
      const made = measureRemembered(key, element, { width, height, insets: spacing, steps: shrinkSteps(textStyleOf(theme, baseStyle)) }, true);
      setOwn(made.measured ? made.scale : 1);
      return made.measured;
    };
    if (find() || typeof ResizeObserver === "undefined") return;
    // Nothing was shown to ask: look again when it is.
    const watch = new ResizeObserver(() => {
      if (find()) watch.disconnect();
    });
    watch.observe(element);
    return () => watch.disconnect();
    // `spacing` is read through the key.
  }, [key, fonts]);

  const peers = together?.peers;
  const group = together?.group ?? "";
  useLayoutEffect(() => {
    if (!peers) return;
    peers.say(group, box, own);
    return () => peers.say(group, box, undefined);
  }, [peers, group, own]);
  const least = useCallback(() => peers?.least(group) ?? 1, [peers, group]);
  const shared = useSyncExternalStore(peers?.subscribe ?? alone, least, least);

  return <TextBlock {...props} fitScale={Math.min(own, shared)} boxRef={box} />;
}

/** The words of a box, set smaller to fit when the text says so. */
export function FittedTextBlock(props: FittedProps): JSX.Element {
  if (props.text.fit === "shrink") return <Shrunk {...props} />;
  const { with: _, ...plain } = props;
  return <TextBlock {...plain} />;
}
