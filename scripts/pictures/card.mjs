// The card that a link to the website or the repository shows: the name, what the app is, and the slides in front of a page. Its two
// pictures are the website's own, so it is drawn after them.

import { readFileSync } from "node:fs";
import { join } from "node:path";

const data = (path, type) => `data:${type};base64,${readFileSync(path).toString("base64")}`;

/** The card as a page of 1280 by 640. */
export function cardHtml(root) {
  const logo = data(join(root, "docs/brand/logo-tile.svg"), "image/svg+xml");
  const [page, slides] = ["page", "slides"].map((name) => data(join(root, `site/img/${name}.webp`), "image/webp"));
  return `<!doctype html><style>
    * { box-sizing: border-box; margin: 0 }
    body { position: relative; overflow: hidden; width: 1280px; height: 640px; background: #f6f5f3; color: #1c1b1a; font-family: "Inter Variable", Inter, system-ui, sans-serif }
    .name { position: absolute; left: 72px; top: 76px; display: flex; align-items: center; gap: 18px; font-size: 34px; font-weight: 700; letter-spacing: -.03em }
    .name img { width: 60px }
    h1 { position: absolute; left: 72px; top: 196px; width: 500px; font-size: 66px; line-height: 1.04; font-weight: 700; letter-spacing: -.045em }
    h1 span { display: block; color: #6b6862 }
    p { position: absolute; left: 72px; top: 474px; width: 450px; font-size: 24px; line-height: 1.42; color: #55524c }
    .shot { position: absolute; border: 1px solid #d9d6d0; border-radius: 12px; box-shadow: 0 24px 60px rgb(28 27 26 / 20%) }
  </style>
  <img class="shot" style="left:640px;top:56px;width:720px" src="${page}">
  <img class="shot" style="left:584px;top:214px;width:760px" src="${slides}">
  <div class="name"><img src="${logo}">KastenFlow</div>
  <h1>Notes, projects and talks <span>in one app</span></h1>
  <p>Plain files on your own computer. Free and open source.</p>`;
}
