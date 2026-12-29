// "On whiteboards and in diagrams": a sticky, a section or a box by its
// words, under the pages that were found. Enter goes to that very thing.

import { useMemo } from "react";

import type { ThingHit } from "../../../lib/vault/types";
import { lineIcon } from "../../../ui/glyph";
import { IconOrEmoji } from "../../../ui/IconOrEmoji";
import { Row } from "../../../ui/Row";
import { RowGroup } from "../../../ui/RowGroup";
import { RowList } from "../../../ui/RowList";
import { useListKeys, type ListGroup } from "../../../ui/useListKeys";
import { readable } from "../../workspace/names";
import { howFrom } from "../../workspace/store";
import { ON, openThing } from "../../workspace/things";

const GROUP = "things";
const NAME = "On whiteboards and in diagrams";
const idOf = (hit: ThingHit, at: number) => `${hit.path}:${hit.node ?? ""}:${at}`;

export function ThingHits({ hits }: { hits: readonly ThingHit[] }) {
  const byId = useMemo(() => new Map(hits.map((hit, i) => [idOf(hit, i), hit])), [hits]);
  const rows = useMemo<ListGroup[]>(() => [{ id: GROUP, items: [...byId.keys()] }], [byId]);
  const keys = useListKeys({
    rows,
    onOpen: (id, event) => {
      const hit = byId.get(id);
      if (hit) openThing(hit, howFrom(event));
    },
    textOf: (id) => byId.get(id)?.snippet ?? "",
  });
  return (
    <section aria-label={NAME}>
      <RowList label={NAME} keys={keys} still>
        <RowGroup id={GROUP} name={NAME}>
          {[...byId].map(([id, hit]) => (
            <Row key={id} id={id} title={readable(hit.snippet, true)} mark={<IconOrEmoji icon={lineIcon(hit.kind)} />} detail={hit.node ? `${ON[hit.kind]} · ${hit.title}` : ON[hit.kind]} />
          ))}
        </RowGroup>
      </RowList>
    </section>
  );
}
