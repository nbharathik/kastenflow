// The editor is made once, while the page's link provider changes with every render: this is the provider the editor holds,
// which passes each call on to the latest one. The calls a page may leave out (a heading's "Copy link to this location",
// the block menu's "Ask AI", "Copy as CSV", "Turn into database", "Move to page…") are offered by the editor only when the provider has
// them, so they are forwarded only when it has them when the editor is made.

import { findLink, type AskBlockSpec, type LinkProvider, type PagesViewApi, type WidgetSpec } from "./links";

/** The provider the editor holds: `current()` is asked at every call, so it is always the page's latest. */
export function forwardLinks(current: () => LinkProvider | undefined): LinkProvider {
  const now = current();
  const forwarded: LinkProvider = {
    pages: () => current()?.pages() ?? [],
    find: (target) => {
      const links = current();
      return links ? findLink(links, target) : null;
    },
    linkText: (page) => current()?.linkText?.(page) ?? page.title,
    open: (title, how, heading) => (heading === undefined ? current()?.open(title, how) : current()?.open(title, how, heading)),
    headings: (page, then) => current()?.headings?.(page, then) ?? [],
    blocks: (page, then) => current()?.blocks?.(page, then) ?? null,
    nameBlock: (page, base, line) => current()?.nameBlock?.(page, base, line) ?? Promise.resolve(null),
    blockWords: (target, name) => current()?.blockWords?.(target, name) ?? null,
    create: (title, open) => current()?.create?.(title, open),
    openFile: (href, how) => current()?.openFile?.(href, how) ?? false,
    embed: (title) => current()?.embed?.(title) ?? null,
    boards: () => current()?.boards?.() ?? [],
    createBoard: (title) => current()?.createBoard?.(title) ?? Promise.resolve(null),
    mountBoard: (host, path, options) => (options ? current()?.mountBoard?.(host, path, options) : current()?.mountBoard?.(host, path)) ?? (() => {}),
    openBoard: (path, how) => current()?.openBoard?.(path, how),
    decks: () => current()?.decks?.() ?? [],
    createDeck: (title) => current()?.createDeck?.(title) ?? Promise.resolve(null),
    mountDeck: (host, path, slide) => current()?.mountDeck?.(host, path, slide) ?? (() => {}),
    openDeck: (path, how) => current()?.openDeck?.(path, how),
    diagrams: () => current()?.diagrams?.() ?? [],
    createDiagram: (title) => current()?.createDiagram?.(title) ?? Promise.resolve(null),
    mountDiagram: (host, path) => current()?.mountDiagram?.(host, path) ?? (() => {}),
    openDiagram: (path, how) => current()?.openDiagram?.(path, how),
    mountAnimation: (host, path, how) => current()?.mountAnimation?.(host, path, how) ?? (() => {}),
    mountSmart: (host, spec) => current()?.mountSmart?.(host, spec) ?? (() => {}),
    smartOff: () => current()?.smartOff?.() ?? null,
    smartStarters: (then) => current()?.smartStarters?.(then) ?? [],
    smartPages: (then) => current()?.smartPages?.(then) ?? [],
    createSmart: (starter) => current()?.createSmart?.(starter) ?? Promise.resolve(null),
    blockGallery: (spot, closed) => current()?.blockGallery?.(spot, closed),
    askSmart: () => current()?.askSmart?.(),
    webTitle: (url) => current()?.webTitle?.(url) ?? Promise.resolve(null),
    placeName: (href) => current()?.placeName?.(href) ?? null,
    people: () => current()?.people?.() ?? [],
    weekStart: () => current()?.weekStart?.() ?? 1,
    openMenu: (event, path, select) => current()?.openMenu?.(event, path, select) ?? false,
    databases: () => current()?.databases?.() ?? [],
    mountDatabase: (host, tag, view) => current()?.mountDatabase?.(host, tag, view) ?? (() => {}),
    openDatabase: (tag, how) => current()?.openDatabase?.(tag, how),
    createDatabase: (name, view) => current()?.createDatabase?.(name, view) ?? Promise.resolve(null),
    madeColumns: () => current()?.madeColumns?.(),
    projectViews: () => current()?.projectViews?.() ?? [],
    isHomePart: (project, name) => current()?.isHomePart?.(project, name) ?? false,
    mountProjectView: (host, project, name) => current()?.mountProjectView?.(host, project, name) ?? (() => {}),
    openProjectView: (project, name, how) => current()?.openProjectView?.(project, name, how),
    viewOf: (tag, view) => current()?.viewOf?.(tag, view) ?? Promise.resolve(null),
    canAskForBlock: () => current()?.canAskForBlock?.() ?? false,
    // Offered only when the page has them: without one the menu shows no such item.
    ...(now?.mountAskBlock ? { mountAskBlock: (host: HTMLElement, spec: AskBlockSpec) => (current() ?? now).mountAskBlock?.(host, spec) ?? (() => {}) } : {}),
    ...(now?.mountWidget ? { mountWidget: (host: HTMLElement, spec: WidgetSpec) => (current() ?? now).mountWidget?.(host, spec) ?? { show: () => {}, unmount: () => {} } } : {}),
    ...(now?.copyLocation ? { copyLocation: (heading: { text: string; nth: number }) => current()?.copyLocation?.(heading) } : {}),
    ...(now?.copyBlock ? { copyBlock: (name: string) => current()?.copyBlock?.(name) } : {}),
    ...(now?.askAbout ? { askAbout: (block: { text: string; heading?: string }) => current()?.askAbout?.(block) } : {}),
    ...(now?.mountPagesView ? { mountPagesView: (host: HTMLElement, api: PagesViewApi) => current()?.mountPagesView?.(host, api) ?? (() => {}) } : {}),
    ...(now?.copyText ? { copyText: (text: string, done: string) => current()?.copyText?.(text, done) } : {}),
    ...(now?.moveBlocks ? { moveBlocks: (...args: Parameters<NonNullable<LinkProvider["moveBlocks"]>>) => current()?.moveBlocks?.(...args) } : {}),
    ...(now?.turnTableIntoDatabase
      ? {
          turnTableIntoDatabase: (...args: Parameters<NonNullable<LinkProvider["turnTableIntoDatabase"]>>) =>
            current()?.turnTableIntoDatabase?.(...args) ?? Promise.resolve({ error: "Databases can be made from a table once the page is saved in a vault." }),
        }
      : {}),
  };
  return forwarded;
}
