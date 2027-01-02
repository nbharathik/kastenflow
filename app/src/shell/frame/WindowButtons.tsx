// The buttons to minimize, maximize and close, where the window has no bar of
// the system's (own-frame.ts). They stand at the window's top right, over
// everything, in a root of their own: whatever goes wrong in the app, the
// window can be closed. Full screen has none.

import "./frame.css";

import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

import { inWindow } from "../../lib/api";
import { ownFrame } from "./own-frame";

/** What the window does for its buttons. */
export interface Frame {
  minimize(): Promise<void>;
  toggleMaximize(): Promise<void>;
  close(): Promise<void>;
  isMaximized(): Promise<boolean>;
  isFullscreen(): Promise<boolean>;
}

/** Lines of one pixel, as the system draws them. */
const GLYPHS = {
  minimize: "M0 5.5h10",
  maximize: "M.5 .5h9v9h-9z",
  restore: "M2.5 2.5v-2h7v7h-2M.5 2.5h7v7h-7z",
  close: "M.5 .5l9 9M9.5 .5l-9 9",
} as const;

const Glyph = ({ of }: { of: keyof typeof GLYPHS }) => (
  <svg viewBox="0 0 10 10" width="10" height="10" aria-hidden="true">
    <path d={GLYPHS[of]} fill="none" stroke="currentColor" />
  </svg>
);

/** How the window stands now, asked again as its size changes. */
function useStands(frame: Frame): { maximized: boolean } {
  const [maximized, setMaximized] = useState(false);
  useEffect(() => {
    let gone = false;
    let asking = false;
    let again = false;
    const look = async () => {
      if (asking) return void (again = true);
      asking = true;
      do {
        again = false;
        const [large, full] = await Promise.all([frame.isMaximized(), frame.isFullscreen()]).catch(() => [false, false]);
        if (gone) return;
        setMaximized(large!);
        document.documentElement.toggleAttribute("data-full", full);
      } while (again);
      asking = false;
    };
    const onResize = () => void look();
    onResize();
    window.addEventListener("resize", onResize);
    return () => {
      gone = true;
      window.removeEventListener("resize", onResize);
    };
  }, [frame]);
  return { maximized };
}

export function WindowButtons({ frame }: { frame: Frame }) {
  const { maximized } = useStands(frame);
  const button = (glyph: keyof typeof GLYPHS, name: string, run: () => Promise<void>) => (
    // As the system's own, they are no Tab stop: Alt+F4 and the Windows key do the same.
    <button type="button" tabIndex={-1} aria-label={name} className={`kasten-window-button is-${glyph}`} onMouseDown={(event) => event.preventDefault()} onClick={() => void run().catch(() => {})}>
      <Glyph of={glyph} />
    </button>
  );
  return (
    <div role="group" aria-label="Window" className="kasten-window-buttons">
      {button("minimize", "Minimize", () => frame.minimize())}
      {maximized ? button("restore", "Restore", () => frame.toggleMaximize()) : button("maximize", "Maximize", () => frame.toggleMaximize())}
      {button("close", "Close", () => frame.close())}
    </div>
  );
}

const NO_WINDOW: Frame = { minimize: async () => {}, toggleMaximize: async () => {}, close: async () => {}, isMaximized: async () => false, isFullscreen: async () => false };

/** Before the first picture: the window's top is the app's own, with its buttons. */
export function drawFrame(): void {
  if (!ownFrame()) return;
  document.documentElement.dataset.frame = "own";
  const place = document.body.appendChild(document.createElement("div"));
  createRoot(place).render(<WindowButtons frame={inWindow() ? getCurrentWindow() : NO_WINDOW} />);
}
