// "Insert in page" for a highlight, in its popup: the quotation goes into the
// page open beside it (with several open, the one picked from a menu), with
// its source, page or address, citation and a link back to this highlight.
// With no page open, a page for notes on the source is made beside it.

import { useRef, useState } from "react";

import type { NoteMeta } from "../../../lib/vault/types";
import { PointMenu } from "../../../shell/PointMenu";
import { IconButton } from "../../../ui/Button";
import { titleOf } from "../../workspace/names";
import { addQuotation, openPages, quotationOf, quoteInNewPage, type Quote } from "./insert-highlight";

interface Props {
  quote: Quote;
  /** Called once the quotation is in a page. */
  onDone(): void;
}

export function InsertHighlight({ quote, onDone }: Props) {
  const [choices, setChoices] = useState<{ pages: NoteMeta[]; x: number; y: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  const put = async (path: string | null) => {
    setBusy(true);
    try {
      const quotation = await quotationOf(quote);
      if (path ? await addQuotation(path, quotation) : await quoteInNewPage(quotation)) onDone();
    } finally {
      setBusy(false);
    }
  };

  const start = () => {
    const pages = openPages(quote);
    if (pages.length < 2) return void put(pages[0]?.path ?? null);
    const at = button.current!.getBoundingClientRect();
    setChoices((open) => (open ? null : { pages, x: at.left, y: at.bottom + 4 }));
  };

  return (
    <>
      <IconButton ref={button} size="sm" icon="quote" label="Insert in page" title="Insert in page, with its source and a link back" aria-haspopup="menu" aria-expanded={choices !== null} disabled={busy} onClick={start} />
      {choices && (
        <PointMenu
          x={choices.x}
          y={choices.y}
          label="Insert in which page?"
          anchor={button}
          items={[{ heading: "Insert in" }, ...choices.pages.map((page) => ({ id: page.path, label: titleOf(page), title: titleOf(page), onSelect: () => void put(page.path) }))]}
          onClose={() => setChoices(null)}
        />
      )}
    </>
  );
}
