// The page of the chosen hit beside the list, scrolled to the words found and
// with them lit. It is the page itself, so it can be read on and written in.

import { memo, useEffect, useRef, type ReactNode } from "react";

import { useLeaveGhost } from "../../lib/presence";
import { useTakesRoom } from "../../lib/room-glide";
import type { VaultClient } from "../../lib/vault/types";
import { IconButton } from "../../ui/Button";
import { IconOrEmoji } from "../../ui/IconOrEmoji";
import { SideEdge } from "../../ui/SideEdge";
import { iconOf, titleOf } from "../workspace/names";
import { LazyNotePage } from "../workspace/page/LazyNotePage";
import { usePageJump } from "../workspace/page/jump";
import { useNote } from "../workspace/store";

export interface Spot {
  path: string;
  /** The words to light, the best first. */
  find: string[];
  /** The sentence they were found in. */
  near?: string;
}

interface Props {
  client: VaultClient;
  spot: Spot;
  onOpen(): void;
  onStep(by: 1 | -1): void;
  onClose(): void;
  /** What it shares its room with, when it was opened or closed by hand; null when it comes with an answer. */
  room(): HTMLElement | null;
}

export const Reader = memo(function Reader({ client, spot, onOpen, onStep, onClose, room }: Props) {
  const note = useNote(spot.path);
  // Each hit in the same page is a jump of its own.
  useEffect(() => {
    usePageJump.setState({ jump: { ...spot, quiet: true, at: Date.now() } });
  }, [spot]);
  if (!note) return null;
  return (
    <Column room={room}>
      <header className="kasten-search-reader-head">
        <span className="kasten-search-reader-title">
          <IconOrEmoji icon={iconOf(note)} /> {titleOf(note)}
        </span>
        <IconButton size="sm" icon="chevron-up" label="Previous hit" title="Previous hit (Shift+F3)" onClick={() => onStep(-1)} />
        <IconButton size="sm" icon="chevron-down" label="Next hit" title="Next hit (F3)" onClick={() => onStep(1)} />
        <IconButton size="sm" icon="expand" label="Open the page" onClick={onOpen} />
        <IconButton size="sm" icon="close" label="Close the page beside" onClick={onClose} />
      </header>
      <div className="kasten-search-reader-body">
        <LazyNotePage key={spot.path} client={client} path={spot.path} peek />
      </div>
    </Column>
  );
});

function Column({ room, children }: { room: Props["room"]; children: ReactNode }) {
  const column = useRef<HTMLElement>(null);
  useTakesRoom(column, room);
  useLeaveGhost(column, 140, true);
  return (
    <aside ref={column} className="kasten-search-reader" aria-label="Page of the chosen hit">
      {children}
      <SideEdge of="search" label="Resize the page beside" edge="left" min={340} max={1200} rest={320} />
    </aside>
  );
}
