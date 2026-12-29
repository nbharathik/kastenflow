// How the closing script reads HTML (see `closed.js`): which tags would make a web view look a name up, open a connection
// or show another page, and HTML without them. It hands what it knows to `closed-tools.js`, which follows it at once.
(function () {
  "use strict";
  if (!window.Document || window.__closed) return;

  // A page can write its own `call` or `toLowerCase`. What is used below was taken before it came, and asks nothing of its world.
  var own = function (method) {
    return Function.prototype.call.bind(method);
  };
  var charAt = own(String.prototype.charCodeAt);
  var find = own(String.prototype.indexOf);
  var cut = own(String.prototype.slice);

  /** What a script that would load ahead says it is instead. */
  var GONE = "gone";
  /** What takes the place of an element without an end tag: one that does nothing, has no end tag either and may stand in a page's head. */
  var NOTHING = "basefont";
  var EMPTY = Object.freeze({ __proto__: null, frame: 1, embed: 1 });
  var FRAME = Object.freeze({ __proto__: null, iframe: 1, frameset: 1, frame: 1, object: 1, embed: 1, portal: 1, fencedframe: 1 });
  /** The attribute that says what the element does. */
  var SAYS = Object.freeze({ __proto__: null, link: "rel", meta: "http-equiv", script: "type" });
  /** What a `<link>` may be. `preload` and `modulepreload` are requests, which the policy holds. */
  var RELS = Object.freeze({ __proto__: null, stylesheet: 1, alternate: 1, icon: 1, shortcut: 1, "mask-icon": 1, "apple-touch-icon": 1, canonical: 1, author: 1, license: 1, help: 1, me: 1, bookmark: 1, tag: 1, nofollow: 1, noopener: 1, noreferrer: 1, external: 1, preload: 1, modulepreload: 1 });
  var EQUIVS = Object.freeze({ __proto__: null, "content-type": 1, "content-security-policy": 1, "content-language": 1, "default-style": 1, "x-ua-compatible": 1 });

  var blank = function (c) {
    return c === 32 || c === 9 || c === 10 || c === 12 || c === 13;
  };
  var ends = function (c) {
    return blank(c) || c === 47 || c === 62;
  };
  /** `text` from `from` to `to` in small letters (the plain ones, which is how HTML compares names). */
  function small(text, from, to) {
    var out = "";
    for (var i = from; i < to; i++) {
      var c = charAt(text, i);
      out += c >= 65 && c <= 90 ? cut("abcdefghijklmnopqrstuvwxyz", c - 65, c - 64) : cut(text, i, i + 1);
    }
    return out;
  }

  /** Whether an element `name` that says `value` (in small letters) would reach out. */
  function reaches(name, value) {
    if (find(value, "&") >= 0) return true;
    var from = 0;
    var to = value.length;
    while (from < to && blank(charAt(value, from))) from++;
    while (to > from && blank(charAt(value, to - 1))) to--;
    if (name === "script") return cut(value, from, to) === "speculationrules";
    if (name === "meta") return from < to && !EQUIVS[cut(value, from, to)];
    while (from < to) {
      var end = from;
      while (end < to && !blank(charAt(value, end))) end++;
      if (!RELS[cut(value, from, end)]) return true;
      from = end;
      while (from < to && blank(charAt(value, from))) from++;
    }
    return false;
  }

  /** Whether an address is plainly a file of the page or of the kit: a relative path of plain letters. */
  function near(href) {
    var at = cut(href, 0, 12) === "smart://kit/" ? 12 : 0;
    if (at === href.length || charAt(href, at) === 47) return false;
    for (var i = at; i < href.length; i++) {
      var c = charAt(href, i);
      if (!((c >= 97 && c <= 122) || (c >= 65 && c <= 90) || (c >= 48 && c <= 57) || c === 45 || c === 46 || c === 47 || c === 95)) return false;
    }
    return true;
  }

  /** Reads the attributes of the tag `name` whose name ends at `at`: 1 when it reaches out, 0 when not, -1 when the tag does not end in this text. */
  function readTag(text, at, name) {
    var size = text.length;
    var says = SAYS[name];
    var bad = false;
    var ahead = false;
    var addresses = 0;
    var far = 0;
    for (;;) {
      while (at < size && (blank(charAt(text, at)) || charAt(text, at) === 47)) at++;
      if (at >= size) return -1;
      if (charAt(text, at) === 62) break;
      var from = at++;
      while (at < size && !ends(charAt(text, at)) && charAt(text, at) !== 61) at++;
      var attribute = small(text, from, at);
      var start = at;
      var stop = at;
      while (at < size && blank(charAt(text, at))) at++;
      if (at < size && charAt(text, at) === 61) {
        at++;
        while (at < size && blank(charAt(text, at))) at++;
        var quote = at < size ? charAt(text, at) : 0;
        if (quote === 34 || quote === 39) {
          start = ++at;
          while (at < size && charAt(text, at) !== quote) at++;
          if (at >= size) return -1;
          stop = at++;
        } else {
          start = at;
          while (at < size && !blank(charAt(text, at)) && charAt(text, at) !== 62) at++;
          stop = at;
        }
      }
      // Of two attributes of one name the page has the first, and what a web view reads ahead of the page may be the last: each counts.
      if (attribute === says) {
        var said = small(text, start, stop);
        bad = bad || reaches(name, said);
        // Nothing reads the words of a script ahead: for one the first counts alone.
        if (name === "script") says = "";
        ahead = ahead || (name === "link" && find(said, "preload") >= 0);
      } else if (attribute === "href") {
        addresses++;
        if (!near(cut(text, start, stop))) far++;
      }
    }
    // A policy holds what is loaded ahead, but only a file that is plainly the page's own is asked for at all.
    return bad || (ahead && (far > 0 || addresses === 0)) ? 1 : 0;
  }

  var ANY = Object.freeze(["link", "meta", "script", "iframe", "frameset", "frame", "object", "embed", "portal", "fencedframe"]);
  /** Where a tag that `shut` could not see the end of begins; -1 for none. */
  var open = -1;

  /**
   * HTML without what reaches out. It looks at every place where such a tag could begin, also inside words, comments and scripts, so
   * how the rest is read cannot hide one. What is written in is never a blank, a quote or a `>`, so no other tag is read differently.
   * An element is given another name and not only another attribute, because a web view that reads ahead takes the last of two.
   */
  function shut(text) {
    var out = "";
    var copied = 0;
    open = -1;
    for (var at = find(text, "<", 0); at >= 0; at = find(text, "<", at + 1)) {
      var closing = charAt(text, at + 1) === 47;
      var start = at + (closing ? 2 : 1);
      for (var n = 0; n < ANY.length; n++) {
        var name = ANY[n];
        // Most tags are told by their first letter, which keeps long lists quick.
        if (start < text.length && (charAt(text, start) | 32) !== charAt(name, 0)) continue;
        var after = start + name.length;
        if (after > text.length) {
          if (open < 0 && small(text, start, text.length) === cut(name, 0, text.length - start)) open = at;
          continue;
        }
        if (small(text, start, after) !== name) continue;
        if (after === text.length) {
          if (open < 0) open = at;
          continue;
        }
        if (!ends(charAt(text, after))) continue;
        if (FRAME[name]) {
          if (!EMPTY[name]) {
            out += cut(text, copied, start) + "x-";
            copied = start;
          } else if (!closing) {
            out += cut(text, copied, start) + NOTHING;
            copied = after;
          }
        } else if (!closing) {
          var verdict = readTag(text, after, name);
          if (verdict < 0 && open < 0) open = at;
          if (verdict > 0) {
            // A script needs its end tag; one that says it is something else first only holds words.
            out += name === "script" ? cut(text, copied, after) + "/type=" + GONE : cut(text, copied, start) + NOTHING;
            copied = after;
          }
        }
        break;
      }
    }
    return out + cut(text, copied);
  }

  Object.defineProperty(window, "__closing", {
    configurable: true,
    value: {
      own: own,
      find: find,
      cut: cut,
      small: small,
      reaches: reaches,
      shut: shut,
      /** Where the last text `shut` was given has a tag that does not end. */
      openAt: function () {
        return open;
      },
      FRAME: FRAME,
      SAYS: SAYS,
    },
  });
})();
