// What is read from the page the person is on, when they ask: its selection, and
// the page with its scripts and styles taken out. `readPage` runs inside the tab
// (the browser sends its text there), so it uses nothing but what it holds itself.
/** Runs in the page. The browser serialises this function and runs it in the
 * tab, so it must not use anything defined outside it. */
export function readPage() {
    // A picture written into the page as data is not one Kasten can link to, and a few of them would leave no room for the words.
    const lighten = (from) => {
        for (const picture of from.querySelectorAll('img[src^="data:" i]'))
            picture.removeAttribute("src");
    };
    const seen = (element) => !element || getComputedStyle(element).visibility === "visible";
    // Copies what lies within `range`, as the browser's own copy does, but without what the page does not show: the
    // person never saw it. Read from the page itself, since only there is it known how an element is drawn.
    const shown = (from, range) => {
        if (from instanceof Text) {
            if (!seen(from.parentElement))
                return null;
            const end = from === range.endContainer ? range.endOffset : from.data.length;
            return document.createTextNode(from.data.slice(from === range.startContainer ? range.startOffset : 0, end));
        }
        if (!(from instanceof Element))
            return null;
        // The brackets around a reading are for whatever cannot draw it above the words, as a note cannot.
        const bracket = from.localName === "rp" && (from.textContent ?? "").trim().length === 1;
        if (!bracket && getComputedStyle(from).display === "none")
            return null;
        const copy = from.cloneNode(false);
        for (const child of from.childNodes) {
            const part = range.intersectsNode(child) ? shown(child, range) : null;
            if (part)
                copy.appendChild(part);
        }
        // An element that is not seen can still hold one that is.
        return seen(from) || copy.hasChildNodes() ? copy : null;
    };
    const selection = window.getSelection();
    let selectionHtml = "";
    let selectionText = "";
    if (selection && !selection.isCollapsed && selection.rangeCount > 0) {
        const box = document.createElement("div");
        for (let i = 0; i < selection.rangeCount; i++) {
            const range = selection.getRangeAt(i);
            const all = range.commonAncestorContainer;
            for (const node of all instanceof Text ? [all] : all.childNodes) {
                const part = range.intersectsNode(node) ? shown(node, range) : null;
                if (part)
                    box.appendChild(part);
            }
        }
        lighten(box);
        selectionHtml = box.innerHTML;
        selectionText = selection.toString();
    }
    // The tags the page describes itself by (read before the copy below loses them): what "Save as paper" sends.
    const meta = [];
    const tags = document.querySelectorAll("meta[name], meta[property]");
    for (let i = 0; i < tags.length && meta.length < 400; i++) {
        const name = String(tags[i].getAttribute("name") ?? tags[i].getAttribute("property") ?? "").toLowerCase().slice(0, 100);
        const content = String(tags[i].getAttribute("content") ?? "").slice(0, 6000);
        if (name && content)
            meta.push([name, content]);
    }
    const ld = [];
    for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
        const text = script.textContent ?? "";
        if (text && text.length <= 100_000 && ld.length < 10)
            ld.push(text);
    }
    const root = document.documentElement.cloneNode(true);
    for (const node of root.querySelectorAll("script, style, noscript, template, iframe, object, embed, canvas, video, audio, link, meta, svg"))
        node.remove();
    lighten(root);
    return {
        title: document.title,
        selectionHtml,
        selectionText,
        html: root.outerHTML,
        text: document.body ? (document.body.innerText ?? document.body.textContent ?? "") : "",
        paper: { meta, ld },
        contentType: document.contentType,
    };
}
/** Whether `url` is a web page the extension may send. */
export function isWebPage(url) {
    return typeof url === "string" && /^https?:\/\/[^\s/@]+(?:[/?#]|$)/i.test(url);
}
/** Whether a tab shows a PDF: the browser's word on it where the page could be read, else how its address ends. (A page
 * about a PDF can have an address that ends the same.) */
export function isPdf(url, read) {
    if (!isWebPage(url))
        return false;
    if (read?.contentType)
        return read.contentType === "application/pdf";
    return /^[^?#]*\.pdf(?:[?#]|$)/i.test(url);
}
