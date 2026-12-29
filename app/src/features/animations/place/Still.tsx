// The still of an animation in a list, in the colours of the page. The file is read when the card comes near the view, and nothing runs.

import { type AnimationFile, type AnimationTheme, readAnimation, stillUrl } from "@kasten-slides/animation";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";

import { setCapped, touch } from "../../../lib/lru";
import type { VaultClient } from "../../../lib/vault/types";
import { Icon } from "../../../ui/Icon";
import { assetVersion, onAssetFiles } from "../../slides/events";
import { useWorkspace } from "../../workspace/store";

/** Files read for their stills; a card that comes back into view does not read its file again. */
const read = new WeakMap<VaultClient, Map<string, Promise<AnimationFile>>>();
const MOST = 200;

function fileAt(client: VaultClient, path: string): Promise<AnimationFile> {
  const files = read.get(client) ?? new Map<string, Promise<AnimationFile>>();
  read.set(client, files);
  const key = `${path}@${assetVersion(path)}`;
  const known = touch(files, key);
  if (known) return known;
  const file = client.animation(path).then((doc) => readAnimation(doc.text));
  setCapped(files, key, file, MOST);
  // It may be there the next time.
  file.catch(() => files.delete(key));
  return file;
}

/** Whether the element has come near the view; it stays true from then on. */
function useNear(): [RefObject<HTMLDivElement | null>, boolean] {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(typeof IntersectionObserver === "undefined");
  useEffect(() => {
    if (near || !ref.current) return;
    const watch = new IntersectionObserver((entries) => entries.some((entry) => entry.isIntersecting) && setNear(true), { rootMargin: "240px" });
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, [near]);
  return [ref, near];
}

export interface StillProps {
  theme: AnimationTheme;
  /** An animation of the vault, or the text of one that is not in it. */
  path?: string;
  text?: string;
}

export function Still({ path, text, theme }: StillProps) {
  const client = useWorkspace((s) => s.client);
  const [box, near] = useNear();
  const [read, setRead] = useState<AnimationFile | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!near || !path || !client) return;
    let gone = false;
    const load = () =>
      fileAt(client, path).then(
        (file) => {
          if (gone) return;
          setRead(file);
          setFailed(false);
        },
        () => !gone && setFailed(true),
      );
    void load();
    const stop = onAssetFiles((paths) => paths.includes(path) && void load());
    return () => {
      gone = true;
      stop();
    };
  }, [near, path, client]);
  const url = useMemo(() => {
    const file = !near ? null : text !== undefined ? readAnimation(text) : read;
    return file?.still ? stillUrl(file, theme) : null;
  }, [near, text, read, theme]);
  return (
    <div ref={box} className="kasten-animation-tile-still">
      {url ? <img src={url} alt="" draggable={false} decoding="async" /> : failed || read ? <Icon name="image" className="size-6 text-faint" /> : null}
    </div>
  );
}
