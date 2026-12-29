// Cutting the drawn box out of the tab's picture, as a PNG in base64. One that
// would take more room than there is gets smaller, never cut.
import { cutOf } from "./area.js";
/** Bytes as base64, a piece at a time: one call cannot take millions of them. */
export function base64(bytes) {
    let text = "";
    for (let at = 0; at < bytes.length; at += 0x8000)
        text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
    return btoa(text);
}
/** By how much a picture of `size` shrinks to come under `most`: a little further than its area says, as edges take more room. */
export const smaller = (size, most) => Math.min(0.9, Math.sqrt(most / size) * 0.95);
/** The part `area` of the picture at `dataUrl`, in at most `most` characters. */
export async function crop(dataUrl, area, most) {
    const image = await createImageBitmap(await (await fetch(dataUrl)).blob());
    try {
        const cut = cutOf(area, image.width, image.height);
        for (let scale = 1;;) {
            const canvas = new OffscreenCanvas(Math.max(1, Math.round(cut.width * scale)), Math.max(1, Math.round(cut.height * scale)));
            const context = canvas.getContext("2d");
            if (!context)
                throw new Error("This browser could not cut the picture out.");
            context.imageSmoothingQuality = "high";
            context.drawImage(image, cut.x, cut.y, cut.width, cut.height, 0, 0, canvas.width, canvas.height);
            const png = base64(new Uint8Array(await (await canvas.convertToBlob({ type: "image/png" })).arrayBuffer()));
            if (png.length <= most || canvas.width * canvas.height === 1)
                return png;
            scale *= smaller(png.length, most);
        }
    }
    finally {
        image.close();
    }
}
