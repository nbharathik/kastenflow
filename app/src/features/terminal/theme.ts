// A terminal's colours: the page, the words and the accent are the app's own
// tokens, read as they are now. The sixteen a program names are here, each
// readable on the page in its theme; the emulator lifts what still is not.

import type { ITheme } from "@xterm/xterm";

type Ansi = Pick<ITheme, "black" | "red" | "green" | "yellow" | "blue" | "magenta" | "cyan" | "white" | "brightBlack" | "brightRed" | "brightGreen" | "brightYellow" | "brightBlue" | "brightMagenta" | "brightCyan" | "brightWhite">;

export const LIGHT: Ansi = {
  black: "#31302e",
  red: "#c4403b",
  green: "#1a7f52",
  yellow: "#a15c07",
  blue: "#0b65b8",
  magenta: "#8f3f97",
  cyan: "#11727f",
  white: "#6f6c67",
  brightBlack: "#64615c",
  brightRed: "#b3322e",
  brightGreen: "#13704a",
  brightYellow: "#8a4e05",
  brightBlue: "#0a57a0",
  brightMagenta: "#7d3485",
  brightCyan: "#0d626d",
  brightWhite: "#45423e",
};

export const DARK: Ansi = {
  black: "#8f8e8b",
  red: "#ff7369",
  green: "#4cc38a",
  yellow: "#f0b43c",
  blue: "#6cb0f7",
  magenta: "#d798e0",
  cyan: "#5cc8d6",
  white: "#d3d1cd",
  brightBlack: "#a3a29f",
  brightRed: "#ff9790",
  brightGreen: "#72dba8",
  brightYellow: "#ffcb66",
  brightBlue: "#94c6fa",
  brightMagenta: "#e6b5ec",
  brightCyan: "#86d9e4",
  brightWhite: "#ffffff",
};

/** A colour as `#rrggbb` with how much of it shows. */
const faded = (colour: string, share: number): string => (/^#[0-9a-f]{6}$/i.test(colour) ? `${colour}${Math.round(share * 255).toString(16).padStart(2, "0")}` : colour);

/** One of the system's own colours, as the browser draws it. */
function systemColour(name: string): string {
  const probe = document.createElement("span");
  probe.style.color = name;
  document.body.append(probe);
  const colour = getComputedStyle(probe).color;
  probe.remove();
  return colour;
}

const forced = (): boolean => typeof matchMedia === "function" && matchMedia("(forced-colors: active)").matches;

/** The colours now. */
export function terminalTheme(): ITheme {
  if (forced()) {
    // High contrast: the person's own few colours, and nothing beside them.
    const page = systemColour("Canvas");
    const words = systemColour("CanvasText");
    const names = Object.keys(LIGHT) as (keyof Ansi)[];
    return { background: page, foreground: words, cursor: words, cursorAccent: page, selectionBackground: systemColour("Highlight"), selectionForeground: systemColour("HighlightText"), ...Object.fromEntries(names.map((name) => [name, words])) };
  }
  const root = getComputedStyle(document.documentElement);
  const token = (name: string, otherwise: string) => root.getPropertyValue(name).trim() || otherwise;
  const dark = document.documentElement.dataset.theme === "dark";
  const page = token("--color-canvas", dark ? "#191919" : "#ffffff");
  const words = token("--color-ink", dark ? "#e8e7e4" : "#31302e");
  const accent = token("--color-accent", dark ? "#4b9bf5" : "#0075de");
  return {
    background: page,
    foreground: words,
    cursor: words,
    cursorAccent: page,
    selectionBackground: faded(accent, 0.3),
    selectionInactiveBackground: faded(accent, 0.2),
    scrollbarSliderBackground: faded(words, 0.16),
    scrollbarSliderHoverBackground: faded(words, 0.28),
    scrollbarSliderActiveBackground: faded(words, 0.36),
    ...(dark ? DARK : LIGHT),
  };
}

export const terminalFont = (): string => getComputedStyle(document.documentElement).getPropertyValue("--font-mono").trim() || "monospace";

/** Tells when the window's colours changed; returns how to stop. */
export function onThemeChange(changed: () => void): () => void {
  const watch = new MutationObserver(changed);
  watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-accent", "data-contrast"] });
  const contrast = typeof matchMedia === "function" ? matchMedia("(forced-colors: active)") : null;
  contrast?.addEventListener("change", changed);
  return () => {
    watch.disconnect();
    contrast?.removeEventListener("change", changed);
  };
}
