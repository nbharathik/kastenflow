// The script every smart page gets before its own code (`lib/closed.js`), run here as a plain script the way the frame
// runs it: the peer-connection constructors are gone from the page's world, and cannot be put back by the page.

import { describe, expect, it } from "vitest";

import cases from "./test-support/closing-cases.json";

const sources = import.meta.glob("./lib/closed*.js", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
// Three files that the app serves as one, in this order.
const source = ["closed", "closed-html", "closed-tools"].map((name) => sources[`./lib/${name}.js`] ?? "").join("");

const NAMES = ["RTCPeerConnection", "webkitRTCPeerConnection", "RTCDataChannel", "WebTransport"];

function frameWindow(): Record<string, unknown> {
  const stand: Record<string, unknown> = { fetch: () => "fetch", location: "here" };
  for (const name of NAMES) stand[name] = function Stub() {};
  return stand;
}

describe("the closing script", () => {
  it("is there, and is plain script", () => {
    expect(source).toContain("RTCPeerConnection");
    expect(source).not.toMatch(/\b(import|export)\b\s/);
  });

  it("takes the peer connection and its ways out away before the page's code runs", () => {
    const window = frameWindow();
    new Function("window", source)(window);
    for (const name of NAMES) expect(window[name], name).toBeUndefined();
  });

  it("leaves everything else the page may use, such as fetch for its own files", () => {
    const window = frameWindow();
    new Function("window", source)(window);
    expect(typeof window["fetch"]).toBe("function");
    expect(window["location"]).toBe("here");
  });

  it("cannot be undone by the page", () => {
    const window = frameWindow();
    new Function("window", source)(window);
    for (const name of NAMES) {
      expect(() => {
        "use strict";
        window[name] = function Back() {};
      }, name).toThrow();
      expect(() => Object.defineProperty(window, name, { value: function Back() {} }), name).toThrow();
      expect(window[name], name).toBeUndefined();
    }
  });

  it("does not fail where a name is already missing", () => {
    const window: Record<string, unknown> = {};
    expect(() => new Function("window", source)(window)).not.toThrow();
    for (const name of NAMES) expect(window[name]).toBeUndefined();
  });
});

describe("the closing script in a page", () => {
  // Run once in this window, as in a page; running it again changes nothing.
  new Function("window", source)(window);
  new Function("window", source)(window);

  it("writes HTML by the same rules as the app does before it serves a page", () => {
    // A template keeps its words as they were written only when they are read back from a script, which reads no tags.
    const read = (html: string) => {
      const holder = document.createElement("script");
      holder.type = "text/plain";
      holder.innerHTML = html;
      return holder.textContent;
    };
    for (const { what, html, shut } of cases) {
      expect(read(html), what).toBe(shut);
      expect(read(shut), what).toBe(shut);
    }
  });

  it("refuses a hint, a refresh and rules by every way to set an attribute", () => {
    const ways: ((element: Element, name: string, value: string) => void)[] = [
      (e, n, v) => e.setAttribute(n, v),
      (e, n, v) => e.setAttribute(n.toUpperCase(), v),
      (e, n, v) => e.setAttributeNS(null, n, v),
      (e, n, v) => Object.assign(e, { [n === "http-equiv" ? "httpEquiv" : n]: v }),
      (e, n, v) => void e.setAttributeNode(Object.assign(document.createAttribute(n), { value: v })),
      (e, n, v) => void e.attributes.setNamedItem(Object.assign(document.createAttribute(n), { value: v })),
      (e, n, v) => (e.setAttribute(n, ""), void (e.getAttributeNode(n)!.value = v)),
      (e, n, v) => (e.setAttribute(n, ""), void (e.getAttributeNode(n)!.nodeValue = v)),
      (e, n, v) => (e.setAttribute(n, ""), void (e.getAttributeNode(n)!.textContent = v)),
    ];
    for (const [name, attribute, bad, good] of [
      ["link", "rel", "PreConnect", "stylesheet"],
      ["meta", "http-equiv", " refresh ", "content-type"],
      ["script", "type", "speculationrules", "module"],
    ] as const) {
      ways.forEach((way, i) => {
        const element = document.createElement(name);
        way(element, attribute, bad);
        expect(element.getAttribute(attribute) ?? "", `${name}, way ${i}`).toBe("");
        way(element, attribute, good);
        expect(element.getAttribute(attribute), `${name}, way ${i}`).toBe(good);
      });
    }
    const link = document.createElement("link");
    link.relList.add("stylesheet", "preconnect");
    link.relList.toggle("prefetch");
    link.relList.replace("stylesheet", "dns-prefetch");
    link.relList.value = "prerender";
    expect(link.rel).toBe("stylesheet");
  });

  it("makes no frames, and leaves everything ordinary alone", () => {
    expect(document.createElement("IFrame").localName).toBe("div");
    expect(document.createElementNS("http://www.w3.org/1999/xhtml", "x:object").localName).toBe("div");
    const box = document.createElement("div");
    box.innerHTML = '<p class="preload" onclick="void 0">a &lt; b</p><style>p{}</style>';
    expect(box.innerHTML).toBe('<p class="preload" onclick="void 0">a &lt; b</p><style>p{}</style>');
    box.classList.add("prefetch");
    expect(box.className).toBe("prefetch");
    box.insertAdjacentHTML("beforeend", "<iframe></iframe>");
    expect(box.querySelector("iframe")).toBeNull();
    box.textContent = "<iframe >";
    expect(box.textContent).toBe("<iframe >");
    const xml = new DOMParser().parseFromString('<a xmlns:h="http://www.w3.org/1999/xhtml"><h:iframe/><h:link rel="preconnect"/></a>', "text/xml");
    expect(xml.documentElement.children).toHaveLength(1);
    expect(xml.documentElement.firstElementChild!.getAttribute("rel")).toBe("");
  });

  it("stops a press on a link to the outside and no other", () => {
    const pressed = (href: string) => {
      const link = document.createElement("a");
      link.setAttribute("href", href);
      document.body.append(link);
      const event = new MouseEvent("click", { bubbles: true, cancelable: true });
      let stopped = false;
      link.addEventListener("click", (e) => {
        stopped = e.defaultPrevented;
        e.preventDefault();
      });
      link.dispatchEvent(event);
      link.remove();
      return stopped;
    };
    expect(pressed("https://x.example/")).toBe(true);
    expect(pressed("mailto:a@x.example")).toBe(true);
    expect(pressed("#part")).toBe(false);
    expect(pressed("views/b.html")).toBe(false);
  });
});
