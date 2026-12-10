import { describe, expect, it } from "vitest";

import { ownPage } from "../../../dev-bench";

const json = "application/json";

describe("ownPage (the results writer takes reports from its own page only)", () => {
  it("takes the harness's own JSON post", () => {
    expect(ownPage({ "content-type": json, host: "localhost:1420", origin: "http://localhost:1420" })).toBe(true);
    expect(ownPage({ "content-type": `${json}; charset=utf-8`, host: "127.0.0.1:1420" })).toBe(true);
  });

  it("refuses another site in the same browser", () => {
    expect(ownPage({ "content-type": json, host: "localhost:1420", origin: "https://example.com" })).toBe(false);
    expect(ownPage({ "content-type": json, host: "localhost:1420", origin: "http://localhost:5173" })).toBe(false);
    expect(ownPage({ "content-type": json, host: "localhost:1420", origin: "null" })).toBe(false);
  });

  it("refuses a simple form post, which a page elsewhere can send without asking", () => {
    expect(ownPage({ "content-type": "text/plain", host: "localhost:1420", origin: "http://localhost:1420" })).toBe(false);
    expect(ownPage({ host: "localhost:1420" })).toBe(false);
  });
});
