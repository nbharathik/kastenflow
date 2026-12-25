// A text change of a page drawn as the page itself: the blocks that changed
// and one either side, new words in green, words that go struck through. It
// has an editor of its own (changes/ReadPage), so it is made only once the
// card comes near the view.

import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";

import { textChanges } from "../changes/text-changes";
import { splitFrontmatter } from "../pages/markdown/frontmatter";
import { pageFiles } from "../workspace/page/page-files";
import { pageLinks } from "../workspace/page/page-links";
import { useWorkspace } from "../workspace/store";
import { excerptOf } from "./excerpt";

const ReadPage = lazy(() => import("../changes/ReadPage"));

interface Props {
  /** The page's path, for its pictures and links. */
  path: string;
  /** The text as it is; null for a page that is new. */
  before: string | null;
  after: string;
  label: string;
}

/** True from the first time the element is near the view. */
function useNear() {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(typeof IntersectionObserver === "undefined");
  useEffect(() => {
    if (near || !ref.current) return;
    const seen = new IntersectionObserver((all) => all.some((one) => one.isIntersecting) && setNear(true), { rootMargin: "300px 0px" });
    seen.observe(ref.current);
    return () => seen.disconnect();
  }, [near]);
  return { ref, near };
}

export function PageChange({ path, before, after, label }: Props) {
  const { ref, near } = useNear();
  const client = useWorkspace((s) => s.client);
  const shown = useMemo(() => (before === null ? { before: null, after: splitFrontmatter(after).body } : excerptOf(textChanges(before, after))), [before, after]);
  const files = useMemo(() => (client ? pageFiles(client, () => path) : undefined), [client, path]);
  const links = useMemo(() => pageLinks(() => path), [path]);
  const waiting = <p className="kr-page-wait" aria-busy="true" />;
  return (
    <div ref={ref} className="kr-page-change">
      {near ? (
        <Suspense fallback={waiting}>
          <ReadPage body={shown.after} against={shown.before} shows="after" files={files} links={links} label={label} />
        </Suspense>
      ) : (
        waiting
      )}
    </div>
  );
}
