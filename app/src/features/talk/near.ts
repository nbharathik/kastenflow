// Which slides are near what is seen of the list: only those are drawn, the others are boxes of the same height.

import { useEffect, useState, type RefObject } from "react";

/** How far above and below still counts, as a share of the list's height: a slide is there before it is scrolled to. */
const MARGIN = "60% 0px";

type Tell = (near: boolean) => void;

export class NearWatch {
  private readonly told = new Map<Element, Tell>();
  private watcher: IntersectionObserver | null = null;

  constructor(private readonly root: () => Element | null) {}

  watch(element: Element, tell: Tell): () => void {
    if (typeof IntersectionObserver === "undefined") {
      tell(true);
      return () => {};
    }
    this.watcher ??= new IntersectionObserver((entries) => entries.forEach((entry) => this.told.get(entry.target)?.(entry.isIntersecting)), { root: this.root(), rootMargin: MARGIN });
    this.told.set(element, tell);
    this.watcher.observe(element);
    return () => {
      this.told.delete(element);
      this.watcher?.unobserve(element);
      if (this.told.size > 0) return;
      this.watcher?.disconnect();
      this.watcher = null;
    };
  }
}

/** Whether `box` is near what is seen. */
export function useNear(watch: NearWatch, box: RefObject<HTMLElement | null>): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!box.current) return;
    return watch.watch(box.current, setNear);
  }, [watch, box]);
  return near;
}
