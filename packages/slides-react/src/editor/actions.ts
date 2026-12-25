// What the editor does by itself when the host does not say otherwise: make
// the file for an export and hand it to the host. A host that has a better way
// (a print dialog, the operating system's save panel) gives its own action, and
// that one is used.
//
// With the window (`ui`) the editor looks over the deck before an export: one that would leave a picture out asks the person before it goes
// on; one that has nothing to ask goes on at once and the person sees nothing. A presentation never asks: people are waiting for it, so it
// starts, and what is missing is said to the person presenting (see present/start.ts).

import { hasAnimations } from "../animation/use.ts";
import type { ExportJob } from "../export/job.ts";
import { showDeck } from "../present/custom-show.ts";
import { nothingToShow } from "../present/plan.ts";
import { keptAnimations } from "./exporting/animations-choice.ts";
import { makeFile } from "./exporting/make-file.ts";
import { type ExportCheck, asksFirst } from "./preflight/gate.ts";
import type { SlidesHost } from "./host.ts";
import type { Exported } from "./session/exporting.ts";
import type { EditorSession } from "./session/session.ts";
import type { EditorActions, EditorUi } from "./ui-state.ts";

type Make = (job: ExportJob) => Promise<Exported> | Exported;

export function defaultActions(session: EditorSession, host: SlidesHost, ui?: EditorUi): EditorActions {
  const tell = (message: string): void => host.notify?.(message);
  const failed = (what: string, error: unknown): void => host.notify?.(`${what} failed: ${error instanceof Error ? error.message : String(error)}`, "failed");
  /**
   * Makes a file. The deck is first looked over for the format of `check`, as a part of the export: it takes a while where the pictures
   * are large, so that shows and can be cancelled too. When the person is asked something, the file is made once they go on. Without the
   * window there is no one to ask.
   */
  const hand = (make: Make, check?: ExportCheck): void => {
    void makeFile(host, async (job) => (ui && check && (await asksFirst(session, ui, check, () => hand(make), job)) ? null : make(job)), ui?.exporting);
  };
  /** Does `go` when the deck has something to show; when every slide is hidden it says so, and nothing is opened, made or printed. */
  const unless = (nothing: string | null, go: () => void): void => {
    if (nothing === null) go();
    else tell(nothing);
  };
  /** The words for a deck with no page to print or draw. */
  const noPages = (): string | null => nothingToShow(session.deck, session.deck.slides.filter((slide) => !slide.hidden).length);
  return {
    present(from, options) {
      unless(nothingToShow(showDeck(session.deck, options?.show)), () => {
        // Loaded when it is first wanted: reveal.js and the presentation are not the editor's to carry at start.
        void import("../present/start.ts")
          .then(({ presentDeck }) => presentDeck(session, host, from, options))
          .catch((error: unknown) => failed("Presenting", error));
      });
    },
    print(options) {
      unless(noPages(), () => void session.exports.print(options).catch((error: unknown) => failed("Printing", error)));
    },
    pdf(options) {
      // The dialog that asks for it has already looked the deck over.
      unless(noPages(), () => hand((job) => session.exports.pdf(options, job)));
    },
    png(options) {
      // The slide being edited is drawn even when it is hidden.
      unless(options.scope === "current" ? null : noPages(), () => hand((job) => session.exports.png(options, job), "png"));
    },
    exportAs(format, options) {
      if (format === "pptx" && hasAnimations(session.deck.slides)) {
        const animations = options?.animations ?? keptAnimations();
        // Asked once, where there is a window to ask in; without an answer the pictures go in.
        if (animations === null && ui) ui.openDialog("pptx");
        else hand((job) => session.exports.pptx({ animations: animations ?? "still" }, job), format);
      } else if (format === "html") unless(nothingToShow(session.deck), () => hand((job) => session.exports.html(options, job), format));
      else if (format === "pptx" || format === "markdown") hand((job) => (format === "pptx" ? session.exports.pptx({}, job) : session.exports.markdown()), format);
      else tell(`Export as ${format} is not available here yet.`);
    },
  };
}
