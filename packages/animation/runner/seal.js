// Keeps what asks for an address out of a program's page. The frame's policy stops every request, but a web view already looks a host up,
// or opens a connection to it, for `<link rel="preconnect">` and for a frame inside that is about to go somewhere. A name can carry words,
// and a page can hold thousands of them. So such elements never come into being here: not by `createElement`, and not in HTML that is
// written as text, by any of the ways a page has for it. One way is left that no page can close, a frame leading itself away; the window
// ends an animation at the first try. Used by the frame of animations and by that of code pictures.
(() => {
  "use strict";
  const BANNED = Object.freeze(Object.assign(Object.create(null), { link: 1, meta: 1, base: 1, iframe: 1, frame: 1, frameset: 1, object: 1, embed: 1, portal: 1, fencedframe: 1 }));

  // A program can write its own `querySelector` or `call`. What is used here was taken before it came, and asks nothing of its world.
  const own = (method) => Function.prototype.call.bind(method);
  /** The getter of a property, wherever in the line of its kinds an engine keeps it. */
  const read = (kind, name) => {
    let at = kind.prototype;
    while (!Object.hasOwn(at, name)) at = Object.getPrototypeOf(at);
    return own(Object.getOwnPropertyDescriptor(at, name).get);
  };
  const lower = own(String.prototype.toLowerCase);
  const first = read(Node, "firstChild");
  const next = read(Node, "nextSibling");
  const above = read(Node, "parentNode");
  const typeOf = read(Node, "nodeType");
  const nameOf = read(Element, "localName");
  const inTemplate = read(HTMLTemplateElement, "content");
  const drop = own(Node.prototype.removeChild);
  const put = own(Node.prototype.insertBefore);
  const setInner = own(Object.getOwnPropertyDescriptor(Element.prototype, "innerHTML").set);
  const copyOf = own(Document.prototype.importNode);
  const make = own(Document.prototype.createElement);
  const makeIn = own(Document.prototype.createElementNS);
  const fragment = own(Document.prototype.createDocumentFragment);
  const startOf = read(Range, "startContainer");
  const hostOf = read(ShadowRoot, "host");
  const parseWhole = own(DOMParser.prototype.parseFromString);
  const makeWhole = own(DOMImplementation.prototype.createDocument);
  const command = own(Document.prototype.execCommand ?? (() => false));
  const define = window.customElements && own(CustomElementRegistry.prototype.define);
  /** A page without a window: nothing in it loads anything. */
  const quiet = document.implementation.createHTMLDocument("");

  Object.defineProperty(window, "__seal", {
    configurable: true,
    /** Closes the page. `told` hears the name of each element that is kept out. */
    value: (told) => {
      const contentOf = (node) => {
        try {
          return inTemplate(node);
        } catch {
          return null; // Only a template of HTML has one.
        }
      };
      const scrub = (root) => {
        for (let at = first(root); at; ) {
          const after = next(at);
          if (typeOf(at) === 1) {
            const name = lower(nameOf(at));
            if (BANNED[name]) {
              drop(root, at);
              told(name);
            } else {
              scrub(at);
              const kept = name === "template" && contentOf(at);
              if (kept) scrub(kept);
            }
          }
          at = after;
        }
        return root;
      };
      /** HTML as it would be read inside `context`, without what is kept out. */
      const parse = (context, html) => {
        const shell = copyOf(quiet, context, false);
        setInner(shell, html);
        const from = scrub(contentOf(shell) ?? shell);
        const out = fragment(document);
        for (let node = first(from); node; node = first(from)) put(out, node, null);
        return out;
      };
      const fill = (to, context, html) => {
        const made = parse(context, html);
        for (let node = first(to); node; node = first(to)) drop(to, node);
        put(to, made, null);
      };
      /** Words that stand beside an element of the page itself are read as if they stood in its body. */
      const around = (node) => (node && typeOf(node) === 1 && lower(nameOf(node)) !== "html" ? node : document.body);

      const change = (target, name, value) => {
        if (target && name in target) Object.defineProperty(target, name, { value, writable: true, configurable: true });
      };
      const setter = (kind, name, set) => {
        const now = Object.getOwnPropertyDescriptor(kind.prototype, name);
        if (now) Object.defineProperty(kind.prototype, name, { ...now, set });
      };
      const { Element: E, ShadowRoot: S, Document: D } = window;
      setter(E, "innerHTML", function (html) {
        fill(contentOf(this) ?? this, this, html);
      });
      setter(S, "innerHTML", function (html) {
        fill(this, hostOf(this), html);
      });
      setter(E, "outerHTML", function (html) {
        const parent = above(this);
        if (!parent) return;
        put(parent, parse(around(parent), html), this);
        drop(parent, this);
      });
      change(E.prototype, "insertAdjacentHTML", function (where, html) {
        const place = lower(`${where}`);
        const beside = place === "beforebegin" || place === "afterend";
        const parent = beside ? above(this) : this;
        if (!parent || !(beside || place === "afterbegin" || place === "beforeend")) throw new SyntaxError(`insertAdjacentHTML has no place “${where}”.`);
        put(parent, parse(around(parent), html), place === "beforebegin" ? this : place === "afterend" ? next(this) : place === "afterbegin" ? first(this) : null);
      });
      for (const name of ["setHTML", "setHTMLUnsafe"]) {
        change(E.prototype, name, function (html) {
          fill(contentOf(this) ?? this, this, html);
        });
        change(S.prototype, name, function (html) {
          fill(this, hostOf(this), html);
        });
      }
      change(Range.prototype, "createContextualFragment", function (html) {
        const at = startOf(this);
        return parse(around(typeOf(at) === 1 ? at : above(at)), html);
      });
      // Writing into a page that is there already would take it away; here the words are added to it.
      const write = (...parts) => put(document.body, parse(document.body, parts.join("")), null);
      change(D.prototype, "write", write);
      change(D.prototype, "writeln", write);
      change(D.prototype, "open", () => document);
      change(D.prototype, "close", () => {});
      change(D.prototype, "execCommand", (name, shown, value) => lower(`${name}`) !== "inserthtml" && command(document, name, shown, value));
      change(D.prototype, "createElement", function (name, options) {
        const node = make(this, name, options);
        if (!BANNED[lower(nameOf(node))]) return node;
        told(lower(nameOf(node)));
        return make(this, "div");
      });
      change(D.prototype, "createElementNS", function (space, name, options) {
        const node = makeIn(this, space, name, options);
        if (!BANNED[lower(nameOf(node))]) return node;
        told(lower(nameOf(node)));
        return make(document, "div");
      });
      const parser = new DOMParser();
      change(DOMParser.prototype, "parseFromString", (words, kind) => scrub(parseWhole(parser, words, kind)));
      for (const name of ["parseHTML", "parseHTMLUnsafe"]) change(D, name, (words) => scrub(parseWhole(parser, words, "text/html")));
      change(DOMImplementation.prototype, "createDocument", function (...parts) {
        return scrub(makeWhole(this, ...parts));
      });
      // An element of the program's own cannot be a kind of `<link>`.
      if (define) change(CustomElementRegistry.prototype, "define", function (name, kind) {
        define(this, name, kind);
      });
      change(window, "XSLTProcessor", undefined);
      // What a later web view adds for writing HTML is not known here.
      const known = /^(?:innerHTML|outerHTML|insertAdjacentHTML|setHTML|setHTMLUnsafe|getHTML|parseHTML|parseHTMLUnsafe)$/;
      for (const target of [E.prototype, S.prototype, D.prototype, D, Range.prototype, HTMLElement.prototype, HTMLTemplateElement.prototype]) {
        for (const name of Object.getOwnPropertyNames(target)) if (/html/i.test(name) && !known.test(name)) change(target, name, undefined);
      }
    },
  });
})();
