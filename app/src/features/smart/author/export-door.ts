// The outer page of a saved copy. No policy stops a script from leading its own
// page to another address, and an address can carry the notes in the copy away
// with it. So the page never runs in the file itself: it runs in a frame that
// may run scripts and nothing else (it cannot lead the file away, open a window
// or send a form), and the file's policy lets that frame show no other page, as
// the door of a page in the app does (`smart-kit/door.html`). The file's own
// script is the one below. What the page says to it is a height and a link's
// address, and both are only shown.

import { EXPORT_CSP } from "./export-stub";

const DOOR_STYLE = `
      :root { color-scheme: light dark; }
      html, body { margin: 0; height: 100%; overflow: hidden; }
      iframe { display: block; width: 100%; height: 100%; border: 0; }
      p { position: fixed; inset: auto 12px 12px; margin: 0; padding: 10px 14px; border-radius: 8px; background: #27272a; color: #fafafa; font: 14px/1.5 system-ui, sans-serif; overflow-wrap: anywhere; max-height: 40%; overflow: auto; }
      p[hidden] { display: none; }
      @media print {
        html, body { height: auto; overflow: visible; }
        iframe { width: var(--wide, 100%); height: var(--tall, 100%); zoom: var(--print, 1); }
        p { display: none; }
      }`;

/** The widest page a browser still makes small enough for a sheet of paper on its own, in pixels. */
const PRINT_WIDTH = 1200;

/** The file's own script: it ends a page that tries to leave, and keeps the frame's size for print. */
const DOOR_SOURCE = `(function () {
  "use strict";
  var ended = false;
  var root = document.documentElement;
  function frame() { return document.querySelector("iframe"); }
  function say(words) {
    var line = document.querySelector("p");
    line.textContent = words;
    line.hidden = false;
  }
  document.addEventListener("securitypolicyviolation", function (event) {
    if (ended || event.effectiveDirective !== "frame-src") return;
    ended = true;
    if (frame()) frame().remove();
    say(/^about/.test(event.blockedURI) ? "This browser does not show the page of this copy." : "This page tried to go to another address, so it was ended. Nothing was sent.");
  });
  window.addEventListener("message", function (event) {
    var inner = frame(), said = event.data;
    if (ended || !inner || event.source !== inner.contentWindow || !said) return;
    if (said.saved === "height" && said.px > 0 && said.px < 200000 && !window.matchMedia("print").matches) {
      root.style.setProperty("--tall", Math.ceil(said.px) + "px");
      root.style.setProperty("--wide", window.innerWidth + "px");
      root.style.setProperty("--print", String(Math.min(1, ${PRINT_WIDTH} / window.innerWidth)));
    }
    if (said.saved === "link" && typeof said.href === "string") say("A saved copy opens no links. The address is: " + said.href.slice(0, 2000));
  });
  window.addEventListener("load", function () { if (frame()) frame().focus(); });
})();`;

const written = (text: string): string => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The file around `page` (a whole HTML document). */
export function behindDoor(page: string, title: string, lang: string): string {
  return `<html${lang ? ` lang="${written(lang)}"` : ""}>
  <head>
    <meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="${EXPORT_CSP}">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${written(title)}</title>
    <style>${DOOR_STYLE}
    </style>
    <script>${DOOR_SOURCE}</script>
  </head>
  <body>
    <iframe sandbox="allow-scripts" referrerpolicy="no-referrer" title="${written(title)}" srcdoc="${written(page)}"></iframe>
    <p role="status" hidden></p>
  </body>
</html>
`;
}
