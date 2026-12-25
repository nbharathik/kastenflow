// An animation of the vault where it is used: a page, a slide, a show. It opens the file at `path` and shows it with the package's
// own view; a program nobody here has seen waits for a click on Play.

import "./setup";

import { type AnimationTheme, AnimationView, type AnimationViewProps, themeFromPage } from "@kasten-slides/animation";
import { useEffect, useState } from "react";

import { useAnimation } from "./use-animation";

/** The page's own colours and letters, light or dark as the app is. */
export function usePageTheme(): AnimationTheme {
  const [theme, setTheme] = useState(() => themeFromPage(document.body));
  useEffect(() => {
    const watch = new MutationObserver(() => setTheme(themeFromPage(document.body)));
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "style"] });
    return () => watch.disconnect();
  }, []);
  return theme;
}

/** `theme` is the page's own unless a deck gives its colours. */
export type VaultAnimationProps = Omit<AnimationViewProps, "file" | "inputs" | "trusted" | "onTrust"> & { path: string };

export function VaultAnimation({ path, ...view }: VaultAnimationProps) {
  const { open, problem, allow } = useAnimation(path);
  const pageTheme = usePageTheme();
  if (problem) {
    return (
      <p role="status" className={view.className ?? "rounded-lg border border-line px-3 py-2 text-13 text-muted"} style={view.style}>
        This animation cannot be shown. {problem}
      </p>
    );
  }
  if (!open) return <div aria-hidden="true" className={view.className} style={{ aspectRatio: "16 / 9", ...view.style }} />;
  return <AnimationView theme={pageTheme} {...view} file={open.file} inputs={open.inputs} trusted={open.known} onTrust={allow} />;
}
