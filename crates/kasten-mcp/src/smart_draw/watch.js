// Put before a smart page's own code in the copy that is drawn: tells the page around it, a few times a second, that
// the page is alive, what stands on it and which errors it made. The page could say something else here; all it would
// change is the words about itself.
(function () {
  "use strict";
  var tell = window.parent.postMessage.bind(window.parent);
  var pictures = __PICTURES__;
  var errors = [];
  var MOST = 30;

  var words = function (v) {
    if (v instanceof Error) return v.message;
    if (typeof v === "string") return v;
    try {
      return JSON.stringify(v) || String(v);
    } catch (e) {
      return String(v);
    }
  };
  function add(kind, message, source, line) {
    message = String(message).slice(0, 500);
    if (errors.length >= MOST || errors.some((e) => e.kind === kind && e.message === message)) return;
    var one = { kind: kind, message: message };
    if (typeof source === "string" && /^[\w./ -]{1,120}$/.test(source)) one.source = source;
    if (one.source && line > 0) one.line = line;
    errors.push(one);
  }
  window.addEventListener("error", (e) => add("error", e.message || "A script failed", e.filename, e.lineno));
  window.addEventListener("unhandledrejection", (e) => add("unhandledrejection", e.reason === undefined ? "A promise was rejected" : words(e.reason)));
  var own = console.error;
  console.error = function () {
    add("console.error", Array.prototype.map.call(arguments, words).join(" "));
    return own.apply(console, arguments);
  };
  document.addEventListener("securitypolicyviolation", (e) => {
    // Pictures are told below, by the name the page gave them.
    if (e.effectiveDirective !== "img-src") add("blocked", "The page tried to load or send something, which a smart page cannot do (" + e.effectiveDirective + ")", e.sourceFile, e.lineNumber);
  });

  // A picture of the page's own folder that a script puts in: there is no folder here, so it gets the picture itself.
  function picture(img) {
    var src = img.getAttribute("src");
    if (!src || /^(?:data|blob):/i.test(src)) return;
    var path = src.split(/[?#]/)[0].replace(/^\.\//, "");
    if (Object.prototype.hasOwnProperty.call(pictures, path)) return void img.setAttribute("src", pictures[path]);
    add("picture", "The picture " + src.slice(0, 200) + " is not in the page's folder");
    img.removeAttribute("src");
  }
  new MutationObserver((changes) => {
    changes.forEach((change) => {
      if (change.type === "attributes") return void (change.target.localName === "img" && picture(change.target));
      change.addedNodes.forEach((node) => {
        if (node.localName === "img") picture(node);
        else if (node.querySelectorAll) node.querySelectorAll("img").forEach(picture);
      });
    });
  }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["src"] });

  function say() {
    var body = document.body;
    var text = body ? String(body.innerText) : "";
    tell({ kfw: { title: String(document.title).slice(0, 200), text: text.slice(0, 8000), cut: text.length > 8000, height: body ? Math.max(body.scrollHeight, document.documentElement.scrollHeight) : 0, errors: errors } }, "*");
  }
  setInterval(say, 100);
  window.addEventListener("load", say);
})();
