// What the editor does by itself when the host does not say otherwise: make
// the file for an export and hand it to the host. A host that has a better way
// (a print dialog, the operating system's save panel) gives its own action, and
// that one is used.
//
// With the window (`ui`) the editor looks over the deck before an export: one that would leave a picture out asks the person before it goes
// on; one that has nothing to ask goes on at once and the person sees nothing. A presentation never asks: people are waiting for it, so it
// starts, and what is missing is said to the person presenting (see present/start.ts).

import type { ExportJob } from "../export/job.ts";
import { showDeck } from "../present/custom-show.ts";
import { nothingToShow } from "../present/plan.ts";
import { makeFile } from "./exporting/make-file.ts";
import { type ExportCheck, checkThen } from "./preflight/gate.ts";
import type { SlidesHost } from "./host.ts";
import type { Exported } from "./session/exporting.ts";
import type { EditorSession } from "./session/session.ts";
import type { EditorActions, EditorUi } from "./ui-state.ts";

export function defaultActions(session: EditorSession, host: SlidesHost, ui?: EditorUi): EditorActions {
  const tell = (message: string): void => host.notify?.(message);
  const hand = (make: (job: ExportJob) => Promise<Exported> | Exported): Promise<void> => makeFile(host, make, ui?.exporting);
  /** Looks the deck over for `format`, then does `go` (at once when there is nothing to look at). Without the window there is no one to ask. */
  const checked = (format: ExportCheck, go: () => void): void => {
    if (!ui) go();
    else void checkThen(session, ui, format, go);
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
          .catch((error: unknown) => tell(`Presenting failed: ${error instanceof Error ? error.message : String(error)}`));
      });
    },
    print(options) {
      unless(noPages(), () => void session.exports.print(options).catch((error: unknown) => tell(`Printing failed: ${error instanceof Error ? error.message : String(error)}`)));
    },
    pdf(options) {
      // The dialog that asks for it has already looked the deck over.
      unless(noPages(), () => void hand((job) => session.exports.pdf(options, job)));
    },
    png(options) {
      // The slide being edited is drawn even when it is hidden.
      unless(options.scope === "current" ? null : noPages(), () => checked("png", () => void hand((job) => session.exports.png(options, job))));
    },
    exportAs(format, options) {
      if (format === "html") unless(nothingToShow(session.deck), () => checked(format, () => void hand((job) => session.exports.html(options, job))));
      else if (format === "pptx" || format === "markdown") checked(format, () => void hand((job) => (format === "pptx" ? session.exports.pptx({}, job) : session.exports.markdown())));
      else tell(`Export as ${format} is not available here yet.`);
    },
  };
}
