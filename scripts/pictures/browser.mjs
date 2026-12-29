// What the scripts that take pictures share: Playwright from wherever it is installed, and WebP written by the browser itself, so no
// other program is needed.

import { execSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";

export async function loadPlaywright() {
  for (const name of ["playwright", "playwright-core"]) {
    try {
      return await import(name);
    } catch {
      try {
        return createRequire(`${execSync("npm root -g").toString().trim()}/`)(name);
      } catch {
        // Try the next name.
      }
    }
  }
  throw new Error("Playwright is not installed");
}

/** A browser; CHROMIUM_PATH picks one already on the computer. */
export async function openBrowser() {
  const { chromium } = await loadPlaywright();
  return chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
}

/**
 * A PNG as WebP, `width` pixels wide (its own width when left out). `crop` keeps a part of it, in shares of the whole: `{ x, y, w, h }`
 * from 0 to 1.
 */
export async function toWebp(page, png, { width, quality = 0.82, crop = { x: 0, y: 0, w: 1, h: 1 } } = {}) {
  const data = await page.evaluate(
    async ({ png, width, quality, crop }) => {
      const picture = await createImageBitmap(new Blob([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))]));
      const from = { w: Math.round(picture.width * crop.w), h: Math.round(picture.height * crop.h) };
      const canvas = document.createElement("canvas");
      canvas.width = width ?? from.w;
      canvas.height = Math.round((canvas.width * from.h) / from.w);
      const draw = canvas.getContext("2d");
      draw.imageSmoothingQuality = "high";
      draw.drawImage(picture, picture.width * crop.x, picture.height * crop.y, from.w, from.h, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/webp", quality).split(",")[1];
    },
    { png: png.toString("base64"), width, quality, crop },
  );
  return Buffer.from(data, "base64");
}

export async function writeWebp(page, png, path, options) {
  const webp = await toWebp(page, png, options);
  writeFileSync(path, webp);
  return `${path} (${Math.round(webp.length / 1024)} kB)`;
}
