// Reads the pages slides were made from, each once however many slides came from it. A page that was moved is looked for by its own id.

import type { HostPageText } from "../host.ts";
import type { EditorSession } from "../session/session.ts";

export interface PageReader {
  readPage(path: string): Promise<HostPageText | undefined>;
}

/** `ids` are the pages' own ids by the path the slides name them with, for those that have one. */
export function pageReader({ host }: EditorSession, ids: ReadonlyMap<string, string>): PageReader {
  const read = new Map<string, Promise<HostPageText | undefined>>();
  let listed: ReturnType<NonNullable<typeof host.listPages>> | undefined;
  const find = async (path: string): Promise<HostPageText | undefined> => {
    const page = await host.readPage?.(path);
    const id = ids.get(path);
    if (page || id === undefined || !host.listPages) return page;
    listed ??= host.listPages();
    const moved = (await listed).find((other) => other.id === id);
    return moved ? host.readPage?.(moved.path) : undefined;
  };
  return {
    readPage(path) {
      let page = read.get(path);
      if (!page) read.set(path, (page = find(path)));
      return page;
    },
  };
}
