// "Easy to read" in Settings: contrast, room between lines and letters,
// underlined links and larger buttons. Each is one attribute on <html>, and
// easy-read.css holds the few values that go with it, as for the theme.

export type Contrast = "system" | "standard" | "more";
export type Spacing = "normal" | "more" | "most";

export interface EasyRead {
  contrast: Contrast;
  /** Room between the lines, and between the letters and words, of page text. */
  lineSpacing: Spacing;
  letterSpacing: Spacing;
  underlineLinks: boolean;
  roomyButtons: boolean;
}

export const EASY_READ: EasyRead = { contrast: "system", lineSpacing: "normal", letterSpacing: "normal", underlineLinks: false, roomyButtons: false };

const CONTRASTS: readonly unknown[] = ["system", "standard", "more"];
const SPACINGS: readonly unknown[] = ["normal", "more", "most"];

/** The choices as they were saved; the usual one for what is missing or not understood. */
export function readEasyRead(saved: Partial<Record<keyof EasyRead, unknown>>): EasyRead {
  const spacing = (value: unknown) => (SPACINGS.includes(value) ? (value as Spacing) : "normal");
  return {
    contrast: CONTRASTS.includes(saved.contrast) ? (saved.contrast as Contrast) : "system",
    lineSpacing: spacing(saved.lineSpacing),
    letterSpacing: spacing(saved.letterSpacing),
    underlineLinks: saved.underlineLinks === true,
    roomyButtons: saved.roomyButtons === true,
  };
}

const MORE = "(prefers-contrast: more)";
const asked = () => typeof window.matchMedia === "function" && window.matchMedia(MORE).matches;

/** Puts the choices on the page. */
export function applyEasyRead({ contrast, lineSpacing, letterSpacing, underlineLinks, roomyButtons }: EasyRead): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement.dataset;
  root.contrast = contrast === "more" || (contrast === "system" && asked()) ? "more" : "standard";
  root.lines = lineSpacing;
  root.letters = letterSpacing;
  root.links = underlineLinks ? "underlined" : "plain";
  root.buttons = roomyButtons ? "roomy" : "usual";
}

/** Applies them again when the computer's own contrast changes; returns how to stop. */
export function watchContrast(current: () => EasyRead): () => void {
  if (typeof window.matchMedia !== "function") return () => {};
  const query = window.matchMedia(MORE);
  const changed = () => applyEasyRead(current());
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
}
