// The dev-only page of the block gallery (`?design=gallery`): the gallery as it
// opens from a page and as "New smart page", with every starter the app ships
// and two sample widgets, in either theme. `for=new` opens the second,
// `state=off` and `state=failed` show it while smart pages are off, and when
// the list could not be read.

import { useEffect, useState } from "react";

import source from "../../../../src-tauri/src/smart/starters.rs?raw";
import { BlockGallery } from "../../../features/smart/gallery/BlockGallery";
import { smartSource } from "../../../features/smart/gallery/smart-source";
import type { GallerySource } from "../../../features/smart/gallery/sources";
import type { AuthorBackend, StarterInfo } from "../../../features/smart/author/backend";
import { usePlugins } from "../../../plugins/registry";
import { Button } from "../../../ui/Button";

const asked = new URLSearchParams(location.search);

/** The starters as the app lists them, read from its own source so that this page never has a list of its own. */
const STARTERS: StarterInfo[] = [...source.matchAll(/starter!\(([^;]*?)\n?\s*\),/g)].map((m) => {
  const [id = "", name = "", summary = "", ...rest] = [...m[1]!.matchAll(/"([^"]*)"/g)].map((one) => one[1]!);
  const group = rest.find((word) => ["Track", "Plan", "Show"].includes(word));
  const icon = rest.find((word) => /^[a-z-]+$/.test(word) && word !== "block" && word !== "page");
  return { id, name, summary, mine: false, ...(icon ? { icon } : {}), ...(group ? { group } : {}) };
});

const backend = {
  starters: async () => {
    if (asked.get("state") === "failed") throw new Error("The app did not answer.");
    return [...STARTERS, { id: "mine:trips", name: "Trips by month", summary: "Your own template", mine: true }];
  },
} as unknown as AuthorBackend;

const widgets: GallerySource = {
  id: "samples",
  load: async () => [
    { id: "clock", name: "Clock", summary: "The time, large enough to read across a room", group: "Time", kind: "widget", icon: "clock", run: () => {} },
    { id: "gauge", name: "Gauge", summary: "One number on a dial", group: "Show", kind: "widget", icon: "gauge", run: () => {} },
  ],
};
const SOURCES = [smartSource(backend), widgets];

export function GalleryPage() {
  const [open, setOpen] = useState<"page" | "new" | null>(asked.get("for") === "new" ? "new" : "page");
  const [last, setLast] = useState("");
  const [target] = useState(() => ({ insert: () => {}, page: "library/design.md" }));
  const [dark, setDark] = useState(asked.get("theme") === "dark");
  useEffect(() => {
    usePlugins.setState({ on: { smart: asked.get("state") !== "off" } });
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [dark]);
  return (
    <div className="flex flex-col items-start gap-3 p-6">
      <Button onClick={() => setOpen("page")}>Add a block</Button>
      <Button onClick={() => setOpen("new")}>New smart page</Button>
      <Button onClick={() => setDark(!dark)}>{dark ? "Light" : "Dark"}</Button>
      <p className="text-13 text-muted">{last && `Picked: ${last}`}</p>
      {open && (
        <BlockGallery
          key={open}
          title={open === "page" ? "Add a block" : "New smart page"}
          verb={open === "page" ? "Add to this page" : "Make the page"}
          target={open === "page" ? target : {}}
          sources={SOURCES}
          onPick={(entry) => setLast(entry.name)}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}
