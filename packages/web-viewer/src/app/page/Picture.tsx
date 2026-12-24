// Pictures. One of the vault comes from GitHub or the device; one on another
// site is never fetched, only linked to, so opening a note tells nobody.

import { useEffect, useRef, useState } from "react";

import type { Picture } from "../../render/index";
import { useApp, useSession } from "../context";
import { Icon } from "../parts";

export function PictureView({ picture, alt }: { picture: Picture; alt: string }) {
  if (picture.from === "web") {
    return (
      <a className="picture-away" href={picture.href} target="_blank" rel="noopener noreferrer">
        <Icon name="image" />
        <span>{alt || "Picture"}</span>
        <small>{new URL(picture.href).hostname}</small>
      </a>
    );
  }
  if (picture.from === "nowhere") return <span className="picture-away"><Icon name="image" /> <span>{alt || "Picture"}</span> <small>not in the vault</small></span>;
  return <VaultPicture key={picture.path} path={picture.path} alt={alt} />;
}

export function VaultPicture({ path, alt }: { path: string; alt: string }) {
  const { session } = useApp();
  const sha = useSession((s) => s.files.get(path)?.sha ?? "");
  const place = useRef<HTMLSpanElement>(null);
  const [near, setNear] = useState(false);
  const [address, setAddress] = useState("");
  const [failed, setFailed] = useState(false);
  const [round, setRound] = useState(0);
  // A picture far down a page is only fetched when the reader comes near it.
  useEffect(() => {
    if (near || !place.current) return;
    const seen = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setNear(true), { rootMargin: "800px" });
    seen.observe(place.current);
    return () => seen.disconnect();
  }, [near]);
  useEffect(() => {
    if (!near || !sha) return;
    let gone = false;
    setFailed(false);
    session.pictures.address(path, sha).then(
      (found) => !gone && setAddress(found),
      () => !gone && setFailed(true),
    );
    return () => {
      gone = true;
    };
  }, [near, session, path, sha, round]);
  if (address && !failed) return <img src={address} alt={alt} decoding="async" onError={() => setFailed(true)} />;
  return (
    <span ref={place} className="picture-wait">
      <Icon name="image" />
      {failed || !sha ? (
        <>
          <span>{alt || path.split("/").pop()}</span>
          <button type="button" onClick={() => setRound(round + 1)}>
            Try again
          </button>
        </>
      ) : (
        <span className="unseen">{alt || "Picture"}</span>
      )}
    </span>
  );
}

export function Figure({ picture, alt, caption, scale }: { picture: Picture; alt: string; caption: string; scale: number }) {
  return (
    <figure style={scale < 1 ? { maxWidth: `max(${Math.round(scale * 100)}%, 160px)` } : undefined}>
      <PictureView picture={picture} alt={alt || caption} />
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}
