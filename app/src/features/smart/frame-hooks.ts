// What a smart page's frame follows in the window around it: the theme,
// whether anybody can see it, and whether the keyboard is in it.

import { useEffect, useState, type RefObject } from "react";

import type { SmartTheme } from "../../lib/vault/smart-types";
import { byKeyboard } from "../../ui/last-input";

export function useAppTheme(): SmartTheme {
  const read = (): SmartTheme => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");
  const [theme, setTheme] = useState<SmartTheme>(read);
  useEffect(() => {
    const watch = new MutationObserver(() => setTheme(read()));
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => watch.disconnect();
  }, []);
  return theme;
}

export function useDocumentVisible(): boolean {
  const [visible, setVisible] = useState(() => document.visibilityState !== "hidden");
  useEffect(() => {
    const change = () => setVisible(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", change);
    return () => document.removeEventListener("visibilitychange", change);
  }, []);
  return visible;
}

/**
 * Whether the box is on screen now, and whether it has been at all. A page
 * is not loaded until its frame is first scrolled into view, and a box that
 * is hidden (a tab kept ready, a folded block) or scrolled away counts as off
 * screen. Without an observer (no layout) it counts as on screen.
 */
export function useOnScreen(box: RefObject<HTMLElement | null>): { seen: boolean; now: boolean } {
  const canObserve = typeof IntersectionObserver !== "undefined";
  const [state, setState] = useState({ seen: !canObserve, now: !canObserve });
  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const watch = new IntersectionObserver((entries) => {
      const last = entries[entries.length - 1];
      if (!last) return;
      setState((was) => ({ seen: was.seen || last.isIntersecting, now: last.isIntersecting }));
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, [box]);
  return state;
}

/**
 * Whether the focus went into the frame by the keyboard. The page inside is
 * another document, so its focus never shows in this one's styles: the window
 * loses the focus while the frame is its active element.
 */
export function useKeyboardInside(frame: RefObject<HTMLIFrameElement | null>): boolean {
  const [inside, setInside] = useState(false);
  useEffect(() => {
    const left = () => setInside(byKeyboard() && frame.current !== null && document.activeElement === frame.current);
    const back = () => setInside(false);
    window.addEventListener("blur", left);
    window.addEventListener("focus", back);
    return () => {
      window.removeEventListener("blur", left);
      window.removeEventListener("focus", back);
    };
  }, [frame]);
  return inside;
}
