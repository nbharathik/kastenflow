// Where a smart page's frame is loaded from: the app's `smart` scheme, at
// `smart://localhost/<frame>/<page id>/<file>` or, where a web view knows only
// http and https (Windows), `http://smart.localhost/<frame>/<page id>/<file>`.
// `<frame>` is a secret the app made for this one frame (`smart_frame_open`);
// the app serves nothing for a secret it does not know, so a page's code, which
// sees only its own address, can neither load another page's files nor send its
// frame to another page. The page id and each part of the file's path are
// encoded on their own, so a slash in a name can never become a second part.
//
// The window's frame does not load the page itself but its door, `…/<frame>/door/<page id>/<file>`:
// a page of the app's own that shows the page in a frame inside and lets it go nowhere else. A page in
// a frame of the window could lead itself to a web address with a person's words in it, because the
// window's policy lets its frames go to the web. Code pictures and animations bring a door with them.

import { convertFileSrc } from "@tauri-apps/api/core";

/** The id of the frames of code pictures and animations (`generator.rs`). */
const GENERATOR_ID = "generator";

/** The scheme's address without a trailing slash. */
export function frameBase(): string {
  try {
    return convertFileSrc("", "smart").replace(/\/+$/, "");
  } catch {
    // No desktop app behind this window (the preview, a test): the form this system would use.
    return typeof navigator !== "undefined" && /windows/i.test(navigator.userAgent) ? "http://smart.localhost" : "smart://localhost";
  }
}

const parts = (path: string) =>
  path
    .replace(/^\/+/, "")
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/");

/** The address the frame with the secret `frame` loads to show a page of the page's folder (`index.html` unless another is named): its door. */
export function frameUrl(frame: string, pageId: string, file = "index.html"): string {
  const door = pageId === GENERATOR_ID ? "" : "door/";
  return `${frameBase()}/${encodeURIComponent(frame)}/${door}${encodeURIComponent(pageId)}/${parts(file)}`;
}
