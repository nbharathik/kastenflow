import type { CSSProperties, JSX, KeyboardEvent, PointerEvent } from "react";

import { colorOf, fontStack } from "../../theme/index.ts";
import { drawerOf } from "../blocks.ts";
import { LaterPart } from "../Boundary.tsx";
import type { ViewProps } from "../context.ts";
import { RawBox } from "./RawView.tsx";

/** What takes letters: the show's own keys wait while the hand is in one. */
const TYPED_IN = "input:not([type=range]):not([type=checkbox]):not([type=radio]), textarea, select";

/** A slider or a button gives the keys back once it is let go, so the next key turns the slide. */
function letGo(event: PointerEvent): void {
  const on = document.activeElement;
  if (on instanceof HTMLElement && event.currentTarget.contains(on) && !on.matches(TYPED_IN)) on.blur();
}

function keys(event: KeyboardEvent): void {
  if (!(event.target instanceof HTMLElement) || !event.target.matches(TYPED_IN)) return;
  if (event.key === "Escape" || event.key === "Enter") event.target.blur();
  event.stopPropagation();
}

/** A block of a page on a slide, drawn by the app in the slide's own colours and letters. It can be used while it is presented. */
export function BlockView({ element, box, cx }: ViewProps<"code">): JSX.Element {
  const Drawer = drawerOf(element.language);
  if (!Drawer) return <RawBox cx={cx} label={element.language} />;
  const { theme } = cx;
  const live = cx.mode === "present";
  const look = {
    width: "100%",
    height: "100%",
    pointerEvents: live ? "auto" : "none",
    "--ks-block-ink": colorOf(theme, "text1"),
    "--ks-block-muted": colorOf(theme, "text2"),
    "--ks-block-accent": colorOf(theme, "accent1"),
    "--ks-block-paper": cx.paper,
    "--ks-block-font": fontStack(theme, "body"),
  } as CSSProperties;
  return (
    <div className="ks-block" style={look} inert={!live} {...(live && { onPointerUp: letGo, onKeyDown: keys })}>
      <LaterPart on={[element.code]}>
        <Drawer source={element.code} live={live} width={box.w} height={box.h} />
      </LaterPart>
    </div>
  );
}
