// What a page's links can do: open and make pages, embed them, and open
// files, boards, decks, diagrams and the web. A plain link reads no file:
// its icon and title come from the list of pages.

import { useMemo } from "react";

import { webTitle } from "../../../lib/api";
import { isDay } from "../../../lib/dates";
import { noteLink } from "../../../lib/kasten-links";
import { showOpenMenu } from "../../../shell/open-menu";
import { showInside } from "../../../shell/sidebar/tree-state";
import type { VaultClient } from "../../../lib/vault/types";
import { openAiPanel } from "../../chat/panels/state";
import type { LinkHow, LinkProvider } from "../../pages/editor/links";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { pageOfHref } from "./page-href";
import { showSpot, spotOfLink } from "../../sources/highlight-request";
import { iconOf, titleOf } from "../names";
import { useWorkspace } from "../store";
import { noteAt } from "../tree";
import { animationLinks } from "./animation-links";
import { blockLinks } from "./block-links";
import { boardLinks } from "./board-links";
import { databaseLinks } from "./database-links";
import { deckLinks } from "./deck-links";
import { diagramLinks } from "./diagram-links";
import { moveBlockLinks } from "./move-blocks";
import { HOLDS_PAGES, newPageHome } from "./new-page-home";
import { pageFiles } from "./page-files";
import { readLayout } from "./page-layout";
import { smartLinks } from "./smart-links";
import { pagesViewLinks } from "./pages-view-links";
import { clicksOpen, linkedNote, pageLink, pageLinks } from "./page-links";
import type { PageSession } from "./page-session";
import { placeName } from "./place-name";
import { peopleLinks } from "./people-links";
import { projectLinks } from "./project-links";
import { tableDatabaseLinks } from "./table-database";
import { offerWidePage } from "./wide-offer";
import { widgetLinks } from "./widget-links";

/** `linksOpen` is where a plain click on the page's links opens. */
export function usePageLinks(client: VaultClient, session: PageSession, linksOpen: LinkHow): LinkProvider {
  return useMemo<LinkProvider>(
    () => clicksOpen({
      ...pageLinks(() => session.path),
      create: async (title, open) => {
        const workspace = useWorkspace.getState();
        if (isDay(title)) {
          if (open) void workspace.openJournal(title, linksOpen);
          return null;
        }
        // A page's sub-page, or from a journal day or a card a page of its own.
        const made = await workspace.create({ kind: "page", title, ...newPageHome(noteAt(workspace.notes, session.path)) }, false);
        // The sidebar shows where it went, unless the person folded this page's row.
        if (made?.meta.parent && !open) showInside(session.path);
        if (made && open) useWorkspace.getState().openPath(made.meta.path, linksOpen);
        return made ? pageLink(made.meta, useWorkspace.getState().notes) : null;
      },
      openFile: (href, how) => {
        const spot = spotOfLink(href, session.path);
        if (spot) showSpot(spot, how);
        if (spot) return true;
        const page = pageOfHref(href, session.path, useWorkspace.getState().notes);
        if (page) useWorkspace.getState().openPath(page.path, how);
        return Boolean(page);
      },
      copyLocation: ({ text, nth }) => {
        const { toast, notes } = useWorkspace.getState();
        const id = noteAt(notes, session.path)?.id;
        if (!id) return toast("This page has no id to link to yet. Save it, then try again");
        void navigator.clipboard?.writeText(noteLink(id, text, nth)).then(
          () => toast("Copied the link to this heading"),
          () => toast("The link could not be copied", "failed"),
        );
      },
      askAbout: (block) => {
        const note = noteAt(useWorkspace.getState().notes, session.path);
        // The panel's code loads when it is first opened; this adds only the call.
        openAiPanel({ path: session.path, ...(note?.id ? { id: note.id } : {}) }, block);
      },
      madeColumns: () => offerWidePage(session),
      copyText: (text, done) => {
        const { toast } = useWorkspace.getState();
        void navigator.clipboard?.writeText(text).then(
          () => toast(done),
          () => toast("It could not be copied", "failed"),
        );
      },
      ...boardLinks(client, () => noteAt(useWorkspace.getState().notes, session.path)),
      ...deckLinks(client, () => noteAt(useWorkspace.getState().notes, session.path)),
      ...diagramLinks(client, () => noteAt(useWorkspace.getState().notes, session.path)),
      ...animationLinks(),
      ...smartLinks(() => session.path),
      ...widgetLinks(() => (noteAt(useWorkspace.getState().notes, session.path) ? session.path : null)),
      ...peopleLinks(),
      webTitle,
      placeName,
      openMenu: (event, path) => {
        showOpenMenu(event, path);
        return true;
      },
      ...databaseLinks(() => (HOLDS_PAGES.has(noteAt(useWorkspace.getState().notes, session.path)?.kind ?? "") ? session.path : null)),
      ...pagesViewLinks(() => session.path),
      ...projectLinks(() => session.path),
      ...tableDatabaseLinks(client, session, () => noteAt(useWorkspace.getState().notes, session.path)),
      ...moveBlockLinks(client, session),
      ...blockLinks(client, session),
      embed: (target) => {
        const note = linkedNote(session.path, target);
        if (!note) return null;
        return {
          stamp: `${note.path}:${note.modified}`,
          load: async () => {
            const files = pageFiles(client, () => note.path);
            const { prefix, body } = splitFrontmatter((await client.read(note.path)).text);
            return {
              path: note.path,
              title: titleOf(note),
              icon: iconOf(note),
              markdown: body,
              url: files.url,
              fileOf: files.path,
              // A smart page shows as its live view; its Markdown is its notes.
              ...(note.id && readLayout(prefix).layout === "smart" ? { smart: { path: note.path, id: note.id } } : {}),
            };
          },
        };
      },
    }, linksOpen),
    [session, client, linksOpen],
  );
}
