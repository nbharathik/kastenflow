// The script every smart page gets before its own code (`lib/closed.js`), run here as a plain script the way the frame
// runs it: the peer-connection constructors are gone from the page's world, and cannot be put back by the page.

import { describe, expect, it } from "vitest";

const sources = import.meta.glob("./lib/closed.js", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const source = Object.values(sources)[0] ?? "";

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
