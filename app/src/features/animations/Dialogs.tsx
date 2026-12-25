// Draws the dialog about animations that is open (open.ts). Each loads by itself.

import { lazy, Suspense } from "react";

import { useAnimationDialog } from "./open";

const Panel = lazy(() => import("./panel/AnimationPanel").then((m) => ({ default: m.AnimationPanel })));
const Write = lazy(() => import("./panel/WriteDialog").then((m) => ({ default: m.WriteDialog })));
const Gallery = lazy(() => import("./GalleryDialog").then((m) => ({ default: m.AnimationGallery })));
const Ask = lazy(() => import("./ask/AskDialog").then((m) => ({ default: m.AskAnimation })));

export default function AnimationDialogs() {
  const dialog = useAnimationDialog((s) => s.dialog);
  const close = useAnimationDialog((s) => s.close);
  if (!dialog) return null;
  return (
    <Suspense fallback={null}>
      {dialog.kind === "panel" && <Panel key={dialog.path} path={dialog.path} code={dialog.code} onClose={close} />}
      {dialog.kind === "write" && <Write insert={dialog.insert} onClose={close} />}
      {dialog.kind === "gallery" && <Gallery request={dialog} onClose={close} />}
      {dialog.kind === "ask" && <Ask request={dialog} onClose={close} />}
    </Suspense>
  );
}
