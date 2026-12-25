import { openElementPage, openPage, pageOfElement, pageOfSlide } from "../../pages/open.ts";
import { breakLink, updatable, updateFromPages } from "../../pages/insert.ts";
import { selectedElements } from "../session/scope.ts";
import type { EditorSession } from "../session/session.ts";
import type { Command } from "./types.ts";

const said = (session: EditorSession, message: string): void => session.host.notify?.(message);

/** What "Update from page" told the person. */
export function reportUpdate(session: EditorSession, done: { updated: number; missing: number; same: number; edited?: number }): void {
  const parts: string[] = [];
  if (done.updated > 0) parts.push(done.updated === 1 ? "Updated from the page." : `Updated ${done.updated} from their pages.`);
  if (done.missing > 0) parts.push(done.missing === 1 ? "A page could not be found." : `${done.missing} pages could not be found.`);
  if (done.edited) parts.push(done.edited === 1 ? "A slide you had changed was left alone: Tools → Review sources… lets you keep it or replace it." : `${done.edited} slides you had changed were left alone: Tools → Review sources… lets you keep or replace them.`);
  if (parts.length === 0) parts.push(done.same > 0 ? "Already up to date." : "Nothing here came from a page.");
  said(session, parts.join(" "));
}

/** Pages of the host: Insert → Page…, bringing what was made from one up to date, and cutting the tie. Each needs a host that has pages. */
export const pageCommands: Command[] = [
  {
    id: "insert.page",
    label: "Page…",
    icon: "file-text",
    enabled: (_state, _ui, host) => host.pickPage !== undefined && host.readPage !== undefined,
    run: ({ ui }) => ui.openDialog("insert-page"),
  },
  {
    id: "insert.slides",
    label: "Slides from another deck…",
    icon: "copy",
    enabled: (_state, _ui, host) => host.insertSlides !== undefined,
    run: ({ session }) => session.host.insertSlides?.(session.state.slideId),
  },
  {
    id: "page.update",
    label: "Update from page",
    icon: "refresh-cw",
    enabled: (state, _ui, host) => host.readPage !== undefined && selectedElements(state).some(updatable),
    run: async ({ session }) => reportUpdate(session, await updateFromPages(session, session.state.selection)),
  },
  {
    id: "page.update-all",
    label: "Update all from their pages",
    icon: "refresh-cw",
    enabled: (_state, _ui, host) => host.readPage !== undefined,
    run: async ({ session, ui }) => {
      const done = await updateFromPages(session);
      // The slides of a talk are shown before they are made again: the review has the ones nobody changed ticked.
      const talk = session.deck.slides.some((slide) => slide.talk != null);
      if (!talk || done.updated + done.missing + done.same + (done.edited ?? 0) > 0) reportUpdate(session, done);
      if (talk) ui.openDialog("review-sources");
    },
  },
  {
    // The slides made from pages, looked at again once the pages have changed: updated, kept as they are, or replaced, as the person chooses.
    id: "page.review-sources",
    label: "Review sources…",
    icon: "list",
    enabled: (_state, _ui, host) => host.readPage !== undefined,
    run: ({ ui }) => ui.openDialog("review-sources"),
  },
  {
    id: "page.break-link",
    label: "Break link to page",
    icon: "unlink",
    enabled: (state) => selectedElements(state).some((element) => element.source != null),
    run: async ({ session }) => {
      for (const id of session.state.selection) {
        const [element] = session.elements.find([id]);
        if (element?.source) await breakLink(session, id);
      }
    },
  },
  {
    id: "page.open",
    label: "Open the page",
    icon: "external-link",
    // Of what is selected, else the page the slide itself came from.
    enabled: (state, _ui, host) => {
      const slide = state.deck.slides.find((one) => one.id === state.slideId);
      return host.openPage !== undefined && (selectedElements(state).some((element) => pageOfElement(element) !== null) || (state.selection.length === 0 && slide !== undefined && pageOfSlide(slide) !== null));
    },
    run: ({ session }) => {
      const element = selectedElements(session.state).find((e) => pageOfElement(e) !== null);
      if (element) return void openElementPage(session.host, element);
      const page = session.state.selection.length === 0 ? pageOfSlide(session.slide) : null;
      if (page) openPage(session.host, page.path, page.section);
    },
  },
];
