// The closing script's last part (see `closed.js`): every tool a page has to make an element, set an attribute or write HTML
// gives no hint, no refresh and no frame, and works as ever for the rest.
(function () {
  "use strict";
  // Taken away before the page's own code can ask for it.
  var kept = window.__closing;
  delete window.__closing;
  if (!kept || window.__closed) return;
  Object.defineProperty(window, "__closed", { value: true });

  var own = kept.own;
  var find = kept.find;
  var cut = kept.cut;
  var small = kept.small;
  var reaches = kept.reaches;
  var shut = kept.shut;
  var openAt = kept.openAt;
  var FRAME = kept.FRAME;
  var SAYS = kept.SAYS;

  /** The property of a kind, wherever in the line of its kinds an engine keeps it. */
  function described(proto, name) {
    for (var at = proto; at; at = Object.getPrototypeOf(at)) {
      var found = Object.getOwnPropertyDescriptor(at, name);
      if (found) return found;
    }
    return undefined;
  }
  var reader = function (kind, name) {
    return own(described(kind.prototype, name).get);
  };
  var D = window.Document;
  var E = window.Element;
  var nameOf = reader(E, "localName");
  var typeOf = reader(window.Node, "nodeType");
  var ownerOf = reader(window.Attr, "ownerElement");
  var attrName = reader(window.Attr, "name");
  var attrValue = reader(window.Attr, "value");
  var valueOf = own(E.prototype.getAttribute);
  var setAttr = own(E.prototype.setAttribute);
  var everyIn = own(D.prototype.querySelectorAll);
  var listLength = reader(window.NodeList, "length");
  var itemOf = own(window.NodeList.prototype.item);
  var removeNode = own(E.prototype.remove);
  var make = own(D.prototype.createElement);
  var warn = window.console && window.console.warn ? window.console.warn.bind(window.console) : function () {};
  var define = Object.defineProperty;

  function refuse(name) {
    warn("KastenFlow: <" + name + "> cannot be used that way in a smart page, because it would reach outside its frame.");
  }

  /** The name of an element, or nothing for what is no element. */
  function nameIn(element) {
    try {
      var name = nameOf(element);
      return small(name, 0, name.length);
    } catch (e) {
      return "";
    }
  }

  /** Whether giving `element` this attribute would make it reach out. */
  function refused(element, attribute, value) {
    var name = nameIn(element);
    var says = SAYS[name];
    if (!says) return false;
    var colon = find(attribute, ":");
    if (small(attribute, colon + 1, attribute.length) !== says || !reaches(name, small(value, 0, value.length))) return false;
    refuse(name);
    return true;
  }

  function change(target, name, wrap) {
    var now = target && Object.getOwnPropertyDescriptor(target, name);
    if (!now || typeof now.value !== "function" || !now.configurable) return;
    define(target, name, { value: wrap(own(now.value)), writable: true, enumerable: now.enumerable, configurable: true });
  }
  function setter(target, name, wrap) {
    var now = target && Object.getOwnPropertyDescriptor(target, name);
    if (!now || !now.set || !now.configurable) return;
    define(target, name, { get: now.get, set: wrap(own(now.set)), enumerable: now.enumerable, configurable: true });
  }
  var kindOf = function (name) {
    return window[name] && window[name].prototype;
  };

  // Attributes, by every way there is to set one.
  change(E.prototype, "setAttribute", function (set) {
    return function setAttribute(name, value) {
      var n = "" + name;
      var v = "" + value;
      if (!refused(this, n, v)) set(this, n, v);
    };
  });
  change(E.prototype, "setAttributeNS", function (set) {
    return function setAttributeNS(space, name, value) {
      var n = "" + name;
      var v = "" + value;
      if (!refused(this, n, v)) set(this, space, n, v);
    };
  });
  var byNode = function (elementOf) {
    return function (set) {
      return function (attribute) {
        if (refused(elementOf(this), attrName(attribute), attrValue(attribute))) return null;
        return set(this, attribute);
      };
    };
  };
  var itself = function (element) {
    return element;
  };
  change(E.prototype, "setAttributeNode", byNode(itself));
  change(E.prototype, "setAttributeNodeNS", byNode(itself));
  // A list of attributes does not say whose it is, so what would reach out in some element is refused in each.
  var anyones = function (set) {
    return function (attribute) {
      var name = attrName(attribute);
      var value = small(attrValue(attribute), 0, attrValue(attribute).length);
      for (var says in SAYS) {
        if (SAYS[says] === small(name, 0, name.length) && reaches(says, value)) {
          refuse(says);
          return null;
        }
      }
      return set(this, attribute);
    };
  };
  change(kindOf("NamedNodeMap"), "setNamedItem", anyones);
  change(kindOf("NamedNodeMap"), "setNamedItemNS", anyones);
  var ofAttribute = function (set) {
    return function (value) {
      // `nodeValue` and `textContent` are every node's; an attribute is a node of kind 2.
      var owner = typeOf(this) === 2 ? ownerOf(this) : null;
      if (!owner) return void set(this, value);
      var v = value === null || value === undefined ? "" : "" + value;
      if (!refused(owner, attrName(this), v)) set(this, v);
    };
  };
  setter(kindOf("Attr"), "value", ofAttribute);
  setter(kindOf("Node"), "nodeValue", ofAttribute);
  setter(kindOf("Node"), "textContent", ofAttribute);
  var says = function (attribute) {
    return function (set) {
      return function (value) {
        var v = "" + value;
        if (!refused(this, attribute, v)) set(this, v);
      };
    };
  };
  setter(kindOf("HTMLLinkElement"), "rel", says("rel"));
  setter(kindOf("HTMLMetaElement"), "httpEquiv", says("http-equiv"));
  setter(kindOf("HTMLScriptElement"), "type", says("type"));

  // `link.relList` is a list of words like `classList`; only the lists of links are looked at.
  var links = kindOf("HTMLLinkElement");
  var list = links && Object.getOwnPropertyDescriptor(links, "relList");
  if (list && list.get && window.WeakSet) {
    var known = new window.WeakSet();
    var keep = own(window.WeakSet.prototype.add);
    var isKnown = own(window.WeakSet.prototype.has);
    var listOf = own(list.get);
    var setRel = own(described(links, "rel").set);
    define(links, "relList", {
      get: function () {
        var found = listOf(this);
        keep(known, found);
        return found;
      },
      set: function (value) {
        setRel(this, value);
      },
      enumerable: list.enumerable,
      configurable: true,
    });
    var words = kindOf("DOMTokenList");
    var bad = function (value) {
      if (!reaches("link", small(value, 0, value.length))) return false;
      refuse("link");
      return true;
    };
    change(words, "add", function (add) {
      return function () {
        for (var i = 0; i < arguments.length; i++) {
          var word = "" + arguments[i];
          if (!isKnown(known, this) || !bad(word)) add(this, word);
        }
      };
    });
    change(words, "toggle", function (toggle) {
      return function (word, force) {
        var w = "" + word;
        if (isKnown(known, this) && bad(w)) return false;
        return arguments.length > 1 ? toggle(this, w, force) : toggle(this, w);
      };
    });
    change(words, "replace", function (replace) {
      return function (was, word) {
        var w = "" + word;
        return isKnown(known, this) && bad(w) ? false : replace(this, was, w);
      };
    });
    setter(words, "value", function (set) {
      return function (value) {
        var v = "" + value;
        if (!isKnown(known, this) || !bad(v)) set(this, v);
      };
    });
  }

  // Elements that show another page are given as an empty box.
  change(D.prototype, "createElement", function (create) {
    return function createElement(name, options) {
      var n = "" + name;
      if (!FRAME[small(n, 0, n.length)]) return options === undefined ? create(this, n) : create(this, n, options);
      refuse(small(n, 0, n.length));
      return create(this, "div");
    };
  });
  change(D.prototype, "createElementNS", function (create) {
    return function createElementNS(space, name, options) {
      var n = "" + name;
      if (!FRAME[small(n, find(n, ":") + 1, n.length)]) return options === undefined ? create(this, space, n) : create(this, space, n, options);
      refuse(small(n, 0, n.length));
      return make(document, "div");
    };
  });
  // An element of the page's own cannot be a kind of frame.
  change(kindOf("CustomElementRegistry"), "define", function (add) {
    return function (name, kind, options) {
      var base = options && options.extends !== undefined ? "" + options.extends : "";
      if (FRAME[small(base, 0, base.length)]) return refuse(base);
      return base ? add(this, name, kind, { extends: base }) : add(this, name, kind);
    };
  });

  // HTML that is written as text, by every way there is.
  var html = function (set) {
    return function (value, options) {
      var text = value === null ? "" : shut("" + value);
      return options === undefined ? set(this, text) : set(this, text, options);
    };
  };
  var later = /html/i;
  [E.prototype, kindOf("HTMLElement"), kindOf("HTMLTemplateElement"), kindOf("ShadowRoot"), D.prototype, D, kindOf("Range")].forEach(function (target) {
    if (!target) return;
    Object.getOwnPropertyNames(target).forEach(function (name) {
      if (!later.test(name) || name === "getHTML") return;
      if (name === "innerHTML" || name === "outerHTML") return setter(target, name, html);
      if (/^(?:setHTML|setHTMLUnsafe|parseHTML|parseHTMLUnsafe)$/.test(name)) return change(target, name, html);
      if (name === "insertAdjacentHTML") {
        return change(target, name, function (insert) {
          return function (where, value) {
            insert(this, where, shut("" + value));
          };
        });
      }
      // What a later web view adds for writing HTML is not known here.
      try {
        define(target, name, { value: undefined, writable: true, configurable: true });
      } catch (e) {
        // An engine that holds on to it: there is nothing more to try.
      }
    });
  });
  change(kindOf("Range"), "createContextualFragment", html);
  change(D.prototype, "execCommand", function (command) {
    return function (name, shown, value) {
      return command(this, "" + name, shown, value === undefined || value === null ? value : shut("" + value));
    };
  });
  // A tag can be written in pieces: what is not at its end yet waits for the rest.
  var waiting = "";
  var writer = function (end) {
    return function (write) {
      return function () {
        var text = waiting;
        for (var i = 0; i < arguments.length; i++) text += "" + arguments[i];
        text += end;
        var closed = shut(text);
        var at = openAt();
        waiting = at < 0 ? "" : cut(text, at);
        write(this, at < 0 ? closed : shut(cut(text, 0, at)));
      };
    };
  };
  change(D.prototype, "write", writer(""));
  change(D.prototype, "writeln", writer("\n"));
  // XML has other ways to write a name than HTML, so its elements are looked at once they are read.
  function clean(made) {
    var all = everyIn(made, "*");
    for (var i = listLength(all) - 1; i >= 0; i--) {
      var element = itemOf(all, i);
      var name = nameIn(element);
      if (FRAME[name]) {
        removeNode(element);
      } else if (SAYS[name]) {
        var said = valueOf(element, SAYS[name]);
        if (said && reaches(name, small(said, 0, said.length))) setAttr(element, SAYS[name], "");
      }
    }
    return made;
  }
  change(kindOf("DOMParser"), "parseFromString", function (parse) {
    return function (text, kind) {
      var k = "" + kind;
      return clean(parse(this, k === "text/html" ? shut("" + text) : text, k));
    };
  });
  change(kindOf("DOMImplementation"), "createDocument", function (create) {
    return function (space, name, type) {
      return clean(create(this, space, name === undefined ? null : name, type === undefined ? null : type));
    };
  });

  // --- Links that are pressed ---------------------------------------------------------------------------------------------------------------

  // The page around this one ends a page that goes to an address outside. A press on an ordinary web link does nothing instead.
  var Anchor = window.HTMLAnchorElement;
  if (Anchor && window.addEventListener && described(Anchor.prototype, "protocol")) {
    var schemeOf = reader(Anchor, "protocol");
    var hostOf = reader(Anchor, "host");
    var pathOf = own(window.Event.prototype.composedPath);
    var prevent = own(window.Event.prototype.preventDefault);
    var here = window.location;
    window.addEventListener(
      "click",
      function (event) {
        var path = pathOf(event);
        for (var i = 0; i < path.length; i++) {
          var scheme;
          var host;
          try {
            scheme = schemeOf(path[i]);
            host = hostOf(path[i]);
          } catch (e) {
            continue; // Not a link.
          }
          var href = valueOf(path[i], "href");
          // A place in the page itself; a page shown inside a saved copy has the address of the file around it.
          if (href === null || cut(href, 0, 1) === "#" || scheme === "javascript:") return;
          if (scheme === here.protocol && host === here.host) return;
          prevent(event);
          warn("KastenFlow: a link to an address outside was pressed in a smart page. A page cannot leave its frame.");
          return;
        }
      },
      true,
    );
  }
})();
