// The screens and their addresses. An address stays behind the `#`, which no
// server ever sees.

export const TABS = ["capture", "notes", "journal", "tasks", "search"] as const;
export type Tab = (typeof TABS)[number];
export type ListName = "inbox" | "library" | "recent" | "chats" | "archived" | "files";

export type Route =
  | { at: Tab }
  | { at: "settings" }
  | { at: "list"; id: ListName }
  | { at: "folder" | "tag" | "day" | "file"; id: string }
  | { at: "note"; id: string; heading?: string };

const LISTS: readonly string[] = ["inbox", "library", "recent", "chats", "archived", "files"];

export const isTab = (route: Route): route is { at: Tab } => (TABS as readonly string[]).includes(route.at);
/** Whether a screen is one thing to read, which a wide window shows beside a list. */
export const isDetail = (route: Route): boolean => route.at === "note" || route.at === "file" || route.at === "settings";

export function toHash(route: Route): string {
  if (!("id" in route)) return `#/${route.at}`;
  const id = route.id.split("/").map(encodeURIComponent).join("/");
  return `#/${route.at}/${id}${route.at === "note" && route.heading ? `?h=${encodeURIComponent(route.heading)}` : ""}`;
}

export function fromHash(hash: string): Route {
  const match = /^#\/([a-z]+)(?:\/([^?]*))?(?:\?h=(.*))?$/.exec(hash);
  if (!match) return { at: "capture" };
  const at = match[1]!;
  const id = decoded(match[2] ?? "");
  if ((TABS as readonly string[]).includes(at)) return { at: at as Tab };
  if (at === "settings") return { at };
  if (at === "list" && LISTS.includes(id)) return { at, id: id as ListName };
  if (id && (at === "folder" || at === "tag" || at === "day" || at === "file")) return { at, id };
  if (id && at === "note") return { at, id, ...(match[3] ? { heading: decoded(match[3]) } : {}) };
  return { at: "capture" };
}

function decoded(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}
