// The panel's Details: the page's properties, one quiet row that adds to
// them, its outline, its highlights, its links and facts about it. What a page
// has nothing of is not there. Schemas and links are read before the first
// draw, so that it is all drawn once.

import { memo, useCallback, useLayoutEffect, useRef, useState } from "react";

import type { NoteMeta, VaultClient } from "../../lib/vault/types";
import { Menu, type MenuEntry } from "../../shell/Menu";
import { Icon } from "../../ui/Icon";
import { PanelGroup } from "../../ui/SidePanel";
import { HighlightsList } from "../annotations/HighlightsSection";
import { LinksGroup } from "./links/LinksGroup";
import { linksNow, loadLinks } from "./links/load-links";
import { About } from "./outline/About";
import { Outline } from "./outline/Outline";
import { PropertiesGroup, type Adding } from "./properties/PropertiesGroup";
import { schemasFor, schemasNow } from "./properties/schemas";
import type { PanelTabProps, PanelTabView } from "./tabs";

function Details({ note, body, page, root, editor, ready, highlights, onComment }: PanelTabProps) {
  const [adding, setAdding] = useState<Adding>(null);
  const add = useRef<HTMLDivElement>(null);
  const back = useRef(false);
  const onAdding = useCallback((next: Adding, byKey = false) => {
    back.current = byKey;
    setAdding(next);
  }, []);
  // Given up by key, the field gives the keyboard back to the button it came from.
  useLayoutEffect(() => {
    if (adding || !back.current) return;
    back.current = false;
    add.current?.querySelector("button")?.focus();
  }, [adding]);

  const marks = highlights?.placed?.length ?? 0;
  return (
    <>
      <PropertiesGroup note={note} page={page} adding={adding} onAdding={onAdding} />
      <div ref={add} className="kasten-panel-adds" hidden={adding === "property"}>
        <AddMenu onAdding={onAdding} onComment={editor && onComment} />
      </div>
      <Outline root={root} editor={editor} ready={ready} body={body} />
      {highlights && editor && (marks > 0 || highlights.error) && (
        <PanelGroup name="highlights" title="Highlights" count={marks || undefined}>
          <HighlightsList model={highlights} editor={editor} ready={ready} />
        </PanelGroup>
      )}
      <LinksGroup note={note} page={page} />
      <About note={note} root={root} editor={editor} ready={ready} body={body} />
    </>
  );
}

/** "+ Add": a tag, a property or a comment. */
const AddMenu = memo(function AddMenu({ onAdding, onComment }: { onAdding: (adding: Adding) => void; onComment?: () => void }) {
  const items: MenuEntry[] = [
    { label: "Tag", icon: <Icon name="tag" className="size-4" />, onSelect: () => onAdding("tag") },
    { label: "Property", icon: <Icon name="list" className="size-4" />, onSelect: () => onAdding("property") },
  ];
  if (onComment) items.push({ label: "Comment", icon: <Icon name="chat" className="size-4" />, onSelect: onComment });
  return (
    <Menu label="Add to this page" items={items} align="left" buttonClass="kasten-panel-add">
      <Icon name="plus" className="size-3.5" /> Add
    </Menu>
  );
});

/** The groups read the page's text themselves once typing pauses: a new `body` alone draws nothing. */
const sameButBody = (was: PanelTabProps, now: PanelTabProps) =>
  was.note === now.note && was.page === now.page && was.root === now.root && was.editor === now.editor && was.ready === now.ready && was.highlights === now.highlights && was.onComment === now.onComment;

export const detailsView: PanelTabView = {
  View: memo(Details, sameButBody),
  gather: (client: VaultClient, note: NoteMeta) => Promise.all([schemasFor(client, note.path), loadLinks(client, note)]),
  gathered: (client: VaultClient, note: NoteMeta) => schemasNow(client, note.path) !== null && linksNow(client, note) !== null,
};
