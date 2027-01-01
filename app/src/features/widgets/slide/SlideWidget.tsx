// A widget on a slide. It is laid out as wide as in a page and drawn as large as its place on the slide allows, in the slide's colours.
// What is changed in it while presenting stays in the show: neither the page nor the deck is written.

import "./slide-widget.css";

import type { SlideBlockProps } from "@kasten-slides/react/blocks";
import { useLayoutEffect, useRef, useState } from "react";

import { atOnce } from "../../../lib/at-once";
import { useLocalHost } from "../ask/local-host";
import { WidgetView } from "../view/WidgetView";

/** As wide as a block of a page, and never drawn more than so many times as large. */
const PAGE = 560;
const LARGEST = 2.2;

export default function SlideWidget({ source: given, live, width, height }: SlideBlockProps) {
  const [edited, setEdited] = useState<{ of: string; source: string } | null>(null);
  const source = edited?.of === given ? edited.source : given;
  const host = useLocalHost(source, (next) => setEdited({ of: given, source: next }), { editable: live });
  const box = useRef<HTMLDivElement>(null);
  const [tall, setTall] = useState(0);
  useLayoutEffect(() => {
    const drawn = box.current;
    if (!drawn) return;
    const measure = () => setTall(drawn.offsetHeight);
    measure();
    if (typeof ResizeObserver !== "function") return;
    const watch = new ResizeObserver(atOnce(measure));
    watch.observe(drawn);
    return () => watch.disconnect();
  }, []);
  const scale = Math.min(width / PAGE, tall > 0 ? height / tall : LARGEST, LARGEST);
  return (
    <div ref={box} className="kasten-slide-widget" style={{ width: PAGE, transform: `scale(${scale})` }}>
      <WidgetView source={source} host={host} />
    </div>
  );
}
