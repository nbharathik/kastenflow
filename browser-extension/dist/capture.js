// Turning what was read into a capture Kasten will take: under its size, with
// tags that are tags, and the right-click choices (page, selection, link,
// picture) as requests.
import { isPdf, isWebPage } from "./page.js";
/** The most a request's JSON may be: under the 2 MB Kasten takes. */
export const MAX_BYTES = 1_900_000;
/** The most tags a capture carries, and the longest tag. */
export const MAX_TAGS = 8;
export const MAX_TAG = 40;
/** The longest note, in characters. */
export const MAX_NOTE = 2000;
const bytes = (text) => new TextEncoder().encode(text).length;
const size = (request) => bytes(JSON.stringify(request));
/** Tags typed as words (`reading, #rust async`): the ones that can be tags, and those that cannot. */
export function parseTags(typed) {
    const tags = [];
    const bad = [];
    for (const word of typed.split(/[\s,;]+/)) {
        const tag = word.replace(/^#+/, "");
        if (!tag)
            continue;
        if (!new RegExp(`^[\\p{L}\\p{N}_/-]{1,${MAX_TAG}}$`, "u").test(tag))
            bad.push(word);
        else if (!tags.some((t) => t.toLowerCase() === tag.toLowerCase()))
            tags.push(tag);
    }
    if (tags.length > MAX_TAGS) {
        bad.push(...tags.splice(MAX_TAGS));
    }
    return { tags, bad };
}
/** What `text` takes up in a request's JSON: its bytes, with the escapes a new line or a quote needs. */
const jsonBytes = (text) => bytes(JSON.stringify(text)) - 2;
/** The start of `text` that fits `room` bytes of JSON, cut at a line or a space, and whether anything was cut. */
export function fit(text, room) {
    if (jsonBytes(text) <= room)
        return { text, cut: false };
    let end = Math.max(0, Math.min(text.length, room));
    while (end > 0 && jsonBytes(text.slice(0, end)) > room)
        end = Math.floor(end * 0.9);
    let head = text.slice(0, end);
    const line = Math.max(head.lastIndexOf("\n"), head.lastIndexOf(" "));
    if (line > end * 0.8)
        head = head.slice(0, line);
    // Half of a letter written as two parts (an emoji) is not text Kasten can read.
    if (/[\ud800-\udbff]$/.test(head))
        head = head.slice(0, -1);
    return { text: head.trimEnd(), cut: true };
}
/** `now` on this computer's clock, to the minute: `2026-12-25T10:00`. */
export function minuteOf(now) {
    const two = (n) => String(n).padStart(2, "0");
    return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}T${two(now.getHours())}:${two(now.getMinutes())}`;
}
/** The capture for `what`: the page's markup if it fits, else its text, else the start of that; a link when there is nothing to take. */
export function build({ url, title, read, what, target, tags, note = "" }) {
    // A PDF goes to the sources, which have no places or tags of their own.
    if (what === "pdf")
        return { request: { url, title: title.trim().slice(0, 300), pdf: true }, kept: "pdf", cut: false };
    const base = { url, title: title.trim().slice(0, 300), target };
    if (tags.length > 0)
        base.tags = tags;
    if (note.trim()) {
        base.note = note.trim();
        base.noted = minuteOf(new Date());
    }
    const markup = what === "selection" ? read?.selectionHtml : what === "page" ? read?.html : "";
    const plain = what === "selection" ? read?.selectionText : what === "page" ? read?.text : "";
    const options = [];
    if (markup?.trim())
        options.push({ request: { ...base, html: markup }, kept: what === "selection" ? "selection" : "page" });
    if (plain?.trim())
        options.push({ request: { ...base, text: plain }, kept: what === "selection" ? "selection" : "text" });
    for (const option of options) {
        if (size(option.request) <= MAX_BYTES)
            return { ...option, cut: false, ...(option !== options[0] ? { plain: true } : {}) };
    }
    const last = options.at(-1);
    if (last?.request.text !== undefined) {
        const room = MAX_BYTES - size({ ...base, text: "" }) - 1024;
        const { text } = fit(last.request.text, Math.max(0, room));
        return { request: { ...base, text }, kept: last.kept, cut: true };
    }
    return { request: base, kept: "link", cut: false };
}
/** Whether the page's tags say that it is a paper or an article. Nearly every page has some tags, such as one for the size of the screen. */
export const isPaper = ({ meta, ld }) => meta.some(([name, content]) => /^(?:citation_|dc\.|dcterms\.|prism\.)/.test(name) || (name === "og:type" && content.trim().toLowerCase() === "article")) ||
    ld.some((text) => /"@type"\s*:\s*\[?[^\]}:]*"(?:(?:Scholarly|Tech|News)?Article|Thesis|Report|Book|Chapter|BlogPosting)"/.test(text));
/** The request "Save as paper" sends: the page's address and title with its tags and nothing of its text. Tags are dropped from the end, never the request refused, if the page has so many that it would not fit. */
export function buildPaper({ url, title, tags }) {
    const base = { url, title: title.trim().slice(0, 300) };
    let meta = tags.meta;
    const request = () => ({ ...base, paper: { meta, ld: tags.ld } });
    while (size(request()) > MAX_BYTES && meta.length > 0)
        meta = meta.slice(0, Math.floor(meta.length / 2));
    return request();
}
/** How long a page may take to be read: one that hangs would hold the capture up for good. */
const READ_MS = 10_000;
/** Reads a tab; null when the browser will not, or when the page does not answer in time. */
export async function readInTime(read, tabId) {
    let timer;
    const late = new Promise((then) => {
        timer = setTimeout(() => then(null), READ_MS);
    });
    try {
        return await Promise.race([read(tabId), late]);
    }
    catch {
        return null;
    }
    finally {
        clearTimeout(timer);
    }
}
/** What a picture's capture holds: its address, as a picture, in the page it is on. */
const pictureHtml = (src) => `<p><img src="${src.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}" alt=""></p>`;
/** Right-click menu entries: an id, what it says and where it shows. */
export const MENU_ITEMS = [
    { id: "kasten-selection", title: "Send selection to KastenFlow", contexts: ["selection"] },
    { id: "kasten-link", title: "Send link to KastenFlow", contexts: ["link"] },
    { id: "kasten-image", title: "Send picture to KastenFlow", contexts: ["image"] },
    { id: "kasten-page", title: "Send page to KastenFlow", contexts: ["page"] },
    { id: "kasten-area", title: "Picture of an area", contexts: ["page", "image", "selection", "link"] },
];
/** The capture a right-click asked for, going to `target`. Throws what went wrong, in words. */
export async function requestFromMenu(click, tab, read, target) {
    const here = tab?.url ?? click.pageUrl;
    const tabRead = async () => (tab?.id !== undefined && isWebPage(here) ? readInTime(read, tab.id) : null);
    switch (click.menuItemId) {
        case "kasten-link": {
            if (!isWebPage(click.linkUrl))
                throw new Error("Only web addresses can be sent to KastenFlow.");
            return build({ url: click.linkUrl, title: click.selectionText ?? "", read: null, what: "link", target, tags: [] });
        }
        case "kasten-image": {
            if (!isWebPage(here))
                throw new Error("Only pictures on web pages can be sent to KastenFlow.");
            if (!isWebPage(click.srcUrl))
                throw new Error("That picture is not a web address, so KastenFlow cannot keep it. Take a picture of the area instead.");
            const picture = { title: tab?.title ?? "", selectionHtml: pictureHtml(click.srcUrl), selectionText: "", html: "", text: "" };
            return build({ url: here, title: tab?.title ?? "", read: picture, what: "selection", target, tags: [] });
        }
        case "kasten-selection": {
            if (!isWebPage(here))
                throw new Error("Only web pages can be sent to KastenFlow.");
            const page = await tabRead();
            const withText = page?.selectionText.trim() ? page : click.selectionText ? { title: tab?.title ?? "", selectionHtml: "", selectionText: click.selectionText, html: "", text: "" } : page;
            return build({ url: here, title: tab?.title ?? page?.title ?? "", read: withText, what: "selection", target, tags: [] });
        }
        case "kasten-page": {
            if (!isWebPage(here))
                throw new Error("Only web pages can be sent to KastenFlow.");
            const page = await tabRead();
            return build({ url: here, title: tab?.title ?? page?.title ?? "", read: page, what: isPdf(here, page) ? "pdf" : page ? "page" : "link", target, tags: [] });
        }
        default:
            throw new Error("KastenFlow does not know that menu entry.");
    }
}
