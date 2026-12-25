// The page around a smart page while its picture is taken. It is KastenFlow's own; the smart page runs in the frame
// inside it, with no address, no rights and no way out. This one builds the page as one text from its files, answers
// what it asks from answers worked out before the browser was started, refuses every change, and writes down what
// stood on it for the program that started the browser. The browser takes the picture when this page has finished
// loading, so a second, empty frame keeps it loading until the smart page has settled.
(() => {
  "use strict";
  const give = JSON.parse(document.getElementById("kf-give").textContent);
  const state = { end: "", asks: [], writes: [], left: [], page: null };
  document.documentElement.dataset.theme = give.init.theme;

  const hold = document.createElement("iframe");
  hold.id = "kf-hold";
  document.body.append(hold);
  hold.contentDocument.open();

  // --- One text from the page's files -------------------------------------------------------------------------------

  const KIT = /^smart:\/\/kit\/([^/]+)\/([^?#]+)/;
  const OUT = /^(?:[a-z][a-z0-9+.-]*:|\/)/i;
  const has = (list, key) => Object.prototype.hasOwnProperty.call(list, key);

  /** `address` as written in the file `from`, as a path in the folder; nothing when it leads out of it. */
  const pathOf = (from, address) => {
    if (OUT.test(address)) return null;
    const parts = from.split("/").slice(0, -1);
    for (const part of address.split(/[?#]/)[0].split("/")) {
      if (part === "..") {
        if (!parts.length) return null;
        parts.pop();
      } else if (part && part !== ".") parts.push(part);
    }
    return parts.join("/");
  };
  /** The text an address of the page leads to, and its name; nothing when it is not there. */
  const textAt = (from, address) => {
    const kit = KIT.exec(address);
    if (kit) return kit[1] === give.kitVersion && has(give.kit, kit[2]) ? { name: `kit/${kit[2]}`, text: give.kit[kit[2]] } : null;
    const path = pathOf(from, address);
    return path !== null && has(give.texts, path) ? { name: path, text: give.texts[path] } : null;
  };
  const missing = (address) => {
    if (address && state.left.length < 30) state.left.push(String(address).slice(0, 200));
  };
  /** Text that cannot end the element it is put in. */
  const within = (text) => text.replace(/<\/(script|style)/gi, "<\\/$1").replace(/<!--/g, "<\\!--");
  const picturesIn = (css, from) =>
    css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (whole, _quote, address) => {
      if (/^(?:data:|#)/i.test(address)) return whole;
      const path = pathOf(from, address);
      if (path !== null && has(give.pictures, path)) return `url("${give.pictures[path]}")`;
      missing(address);
      return "none";
    });

  function build() {
    const from = give.entry;
    const doc = new DOMParser().parseFromString(give.texts[from], "text/html");
    for (const gone of doc.querySelectorAll("iframe, frame, frameset, object, embed, applet, base, meta[http-equiv], link:not([rel~='stylesheet'])")) {
      missing(gone.getAttribute("src") ?? gone.getAttribute("href") ?? gone.getAttribute("data"));
      gone.remove();
    }
    for (const link of doc.querySelectorAll('link[rel~="stylesheet"]')) {
      const found = textAt(from, link.getAttribute("href") ?? "");
      if (!found) {
        missing(link.getAttribute("href"));
        link.remove();
        continue;
      }
      const style = doc.createElement("style");
      if (link.media) style.media = link.media;
      style.textContent = within(picturesIn(found.text, found.name));
      link.replaceWith(style);
    }
    const late = [];
    for (const script of doc.querySelectorAll("script[src]")) {
      const found = textAt(from, script.getAttribute("src"));
      if (!found) {
        missing(script.getAttribute("src"));
        script.remove();
        continue;
      }
      const own = doc.createElement("script");
      if (script.type) own.type = script.type;
      own.textContent = `${within(found.text)}\n//# sourceURL=${found.name}`;
      // A script written into the page runs where it stands; one that waits for the page has to stand at the end.
      if ((script.defer || script.async) && script.type !== "module") {
        late.push(own);
        script.remove();
      } else script.replaceWith(own);
    }
    doc.body.append(...late);
    for (const img of doc.querySelectorAll("img")) {
      img.removeAttribute("srcset");
      const path = pathOf(from, img.getAttribute("src") ?? "");
      if (path !== null && has(give.pictures, path)) img.setAttribute("src", give.pictures[path]);
    }
    const first = [give.closed, give.watch.replace("__PICTURES__", () => JSON.stringify(give.pictures).replace(/</g, "\\u003c"))].map((text) => {
      const script = doc.createElement("script");
      script.textContent = within(text);
      return script;
    });
    doc.head.prepend(...first);
    return `<!doctype html>\n${doc.documentElement.outerHTML}`;
  }

  // --- The answers ----------------------------------------------------------------------------------------------------

  const frame = document.createElement("iframe");
  const send = (message) => frame.contentWindow.postMessage(message, "*");
  const refuse = (id, code, message) => send({ id, ok: false, error: { code, message } });
  const WRITES = ["update", "addTags", "createNote", "append", "toggleTodo", "dataSet"];
  const READS = ["query", "list", "read", "search", "journal", "project", "tasks", "board"];
  const QUIET = ["resize", "log", "report", "unwatch", "open"];
  let greeted = false;

  function answer({ id, kind, args }) {
    if (kind === "theme") return send({ id, ok: true, value: give.init.theme });
    if (QUIET.includes(kind)) return send({ id, ok: true });
    if (WRITES.includes(kind)) {
      if (state.writes.length < 20) state.writes.push(kind);
      return refuse(id, "refused", "This is only a picture of the page, so it cannot change anything.");
    }
    const as = kind === "watch" ? "query" : kind;
    if (!READS.includes(as)) return refuse(id, "bad_request", "That call is not one the app knows.");
    const spec = (kind === "watch" ? args?.query : args) ?? null;
    const key = JSON.stringify([as, spec]);
    if (has(give.answers, key)) {
      const known = give.answers[key];
      return known.error ? refuse(id, known.error.code, known.error.message) : send({ id, ok: true, value: known.value });
    }
    if (give.last || key.length > 4000 || state.asks.length >= 40) return refuse(id, "not_found", "The picture was taken without an answer to that request.");
    if (!state.asks.includes(key)) state.asks.push(key);
  }

  // --- Waiting for the page -------------------------------------------------------------------------------------------

  const began = performance.now();
  let beat = began;
  let changed = began;
  let was = "";
  let loads = 0;
  let timer = 0;

  function finish(end) {
    if (state.end) return;
    state.end = end;
    clearInterval(timer);
    // A page that hangs or has left is not shown: the browser would wait for it.
    if (end !== "settled") frame.remove();
    document.getElementById("kf-said").textContent = encodeURIComponent(JSON.stringify(state));
    hold.contentDocument.close();
  }

  window.addEventListener("message", ({ source, data }) => {
    if (state.end || source !== frame.contentWindow || typeof data !== "object" || data === null) return;
    if (typeof data.id === "number" && typeof data.kind === "string") {
      if (!greeted) send(give.init);
      greeted = true;
      changed = performance.now();
      return answer(data);
    }
    if (typeof data.kfw !== "object") return;
    beat = performance.now();
    const now = JSON.stringify(data.kfw);
    if (now === was || now.length > 200000) return;
    was = now;
    changed = beat;
    state.page = data.kfw;
  });
  // The frame may show nothing but the text it was given, so a page that leads itself elsewhere is seen here.
  document.addEventListener("securitypolicyviolation", ({ effectiveDirective }) => {
    if (effectiveDirective === "frame-src") finish("left");
  });
  frame.addEventListener("load", () => {
    if (++loads > 1) return finish("left");
    send(give.init);
  });
  timer = setInterval(() => {
    const now = performance.now();
    if (now - beat > give.silent) finish("silent");
    // It speaks ten times a second: one that has just gone quiet has not settled, it hangs.
    else if (now - beat < 300 && state.page && ((now - began > 800 && now - changed > 450) || now - began > give.most)) finish("settled");
  }, 50);

  try {
    frame.setAttribute("sandbox", "allow-scripts");
    frame.referrerPolicy = "no-referrer";
    frame.srcdoc = build();
    // Heard by the program outside: from here on, a browser that does not come back is held up by the page.
    console.log("kf-ready");
    document.body.append(frame);
  } catch (e) {
    state.left.push(`The page could not be put together: ${String(e).slice(0, 200)}`);
    finish("broken");
  }
})();
