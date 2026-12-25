// Talking to Kasten: a few requests to 127.0.0.1, with what went wrong said in
// words a person can act on. No cookies, no referrer, never to any other address.

import type { Fetch } from "./env.js";
import { newNonce, provesPairing } from "./hello.js";
import type { CaptureRequest, Existing, Paired, Saved, Targets } from "./model.js";

/** What kind of trouble a request ran into. */
export type Trouble =
  /** Kasten did not answer, or what did could not show that it is Kasten: it is closed, or the port is another. */
  | "closed"
  /** A Kasten from before the hello: nothing is sent to it until it is updated. */
  | "old"
  /** It says that it does not know this pairing. Nothing proves that, so the token stays until the person unpairs. */
  | "unknown"
  /** Kasten is there, but this one request took too long. */
  | "slow"
  /** Kasten answered that the extension door is off, or the vault is still opening. */
  | "off"
  /** The token is not (or no longer) one Kasten knows. */
  | "unpaired"
  /** Kasten turned the request away (a wrong pairing code, a wrong place). */
  | "refused"
  /** The capture was not something Kasten can keep. */
  | "invalid"
  /** Over the size a capture may be. */
  | "too-big"
  /** Too many requests in a minute. */
  | "busy"
  /** The page is saved already; nothing was written. `existing` names the cards. */
  | "saved"
  | "other";

export class KastenError extends Error {
  constructor(
    readonly trouble: Trouble,
    message: string,
    readonly status = 0,
    readonly existing: readonly Existing[] = [],
  ) {
    super(message);
    this.name = "KastenError";
  }
}

/** How long a request may take: a big page is read and written in a second or two. */
const TIMEOUT_MS = 20_000;

/** How often a PDF is asked after: Kasten answers after 15 seconds at most, so this is about as long as it tries itself. */
const PDF_ASKS = 22;

/** The address Kasten's extension routes are on. */
export const baseUrl = (port: number): string => `http://127.0.0.1:${port}`;

function troubleOf(status: number): Trouble {
  switch (status) {
    case 401:
      return "unpaired";
    case 403:
      return "refused";
    case 503:
      return "off";
    case 413:
      return "too-big";
    case 429:
      return "busy";
    case 400:
    case 404:
    case 415:
    case 422:
      return "invalid";
    default:
      return "other";
  }
}

/** Why a request was refused, in the answer's words; empty when it gives none. */
const errorIn = (answer: unknown): string => (answer && typeof answer === "object" && "error" in answer && typeof answer.error === "string" ? answer.error : "");

/** The cards a 409 answer names; none when it names any it cannot read. */
function savedCards(answer: unknown): Existing[] {
  const list = answer && typeof answer === "object" && "existing" in answer && Array.isArray(answer.existing) ? (answer.existing as unknown[]) : [];
  const cards: Existing[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") return [];
    const { path, title, captured } = item as Record<string, unknown>;
    if (typeof path !== "string" || typeof title !== "string") return [];
    cards.push({ path, title, captured: typeof captured === "string" ? captured : null });
  }
  return cards;
}

const text = (value: unknown): value is string => typeof value === "string" && value !== "";
const listOf = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object") : []);

/** The places in an answer; what cannot be read is left out, so an odd one costs its own line and not the popup. */
function placesIn(answer: Record<string, unknown>): Targets {
  const inbox = answer["inbox"] as { name?: unknown } | null | undefined;
  return {
    vault: text(answer["vault"]) ? answer["vault"] : "",
    inbox: { name: text(inbox?.name) ? inbox.name : "Captures" },
    projects: listOf(answer["projects"]).flatMap(({ id, name }) => (text(id) ? [{ id, name: text(name) ? name : id }] : [])),
    pages: listOf(answer["pages"]).flatMap(({ path, title }) => (text(path) ? [{ path, title: text(title) ? title : path }] : [])),
  };
}

/** What Kasten kept, as its answer says. */
function savedIn({ ok, path, title, place, already }: Record<string, unknown>): Saved {
  if (ok !== true || typeof title !== "string" || typeof place !== "string") throw notKasten(200);
  return { ok, path: typeof path === "string" ? path : "", title, place, ...(already === true ? { already } : {}) };
}

const notKasten = (status: number) => new KastenError("other", "That did not look like an answer from KastenFlow. Another program may be using its port.", status);

export class Kasten {
  constructor(
    private readonly port: number,
    private readonly token: string | null,
    private readonly send: Fetch = (url, init) => fetch(url, init),
  ) {}

  private async call(path: string, body?: unknown, clip?: string): Promise<Record<string, unknown>> {
    const headers: Record<string, string> = {};
    if (clip) headers["X-Kasten-Clip"] = clip;
    if (this.token) {
      // Each time: Kasten may have been closed since the last one.
      await this.hello(this.token);
      headers["Authorization"] = `Bearer ${this.token}`;
    }
    const { response, answer } = await this.ask(path, headers, body);
    if (!response.ok) {
      const said = errorIn(answer);
      // A 409 that names cards says the page is saved; any other 409 is a refusal like the rest.
      const saved = response.status === 409 ? savedCards(answer) : [];
      // Busy with this clip, or with others of its kind: the ones behind it need not wait.
      const keeping = Boolean(answer && typeof answer === "object" && "keeping" in answer && answer.keeping === true);
      // Kasten always says why. A refusal without a reason is another program's, and says nothing of the capture.
      const trouble = saved.length > 0 ? "saved" : said && !keeping ? troubleOf(response.status) : "other";
      throw new KastenError(trouble, said || `KastenFlow refused that (${response.status}).`, response.status, saved);
    }
    if (!answer || typeof answer !== "object") throw notKasten(response.status);
    return answer as Record<string, unknown>;
  }

  /** Asks for the proof that this is the Kasten the browser was paired with, and throws without it. What an answer
   * without proof says is not shown and changes nothing here: clips and token stay. */
  private async hello(token: string): Promise<void> {
    const nonce = newNonce();
    const { response, answer } = await this.ask("/v1/hello", {}, { nonce });
    const proof = answer && typeof answer === "object" && "proof" in answer ? answer.proof : null;
    if (response.ok && (await provesPairing(proof, token, this.port, nonce))) return;
    const { status } = response;
    if (status === 404 && errorIn(answer)) throw new KastenError("old", "Update KastenFlow: the one on this computer is too old for this extension.", status);
    if (status === 401) throw new KastenError("unknown", "KastenFlow does not know this browser's pairing. Open this popup, press “Unpair this browser”, then pair it again.", status);
    if (status === 429) throw new KastenError("busy", "KastenFlow has had many requests. Try again in a minute.", status);
    throw new KastenError("closed", `What answered at 127.0.0.1:${this.port} is not the KastenFlow this browser is paired with, so nothing was sent. Open KastenFlow, and check the port in Settings → Browser.`, status);
  }

  /** One request, and its answer as JSON (null for anything else). */
  private async ask(path: string, headers: Record<string, string>, body?: unknown): Promise<{ response: Response; answer: unknown }> {
    let response: Response;
    try {
      response = await this.send(`${baseUrl(this.port)}${path}`, {
        method: "POST",
        headers: body === undefined ? headers : { "Content-Type": "application/json", ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
        credentials: "omit",
        cache: "no-store",
        referrerPolicy: "no-referrer",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") {
        // With the token it goes to a Kasten that has just said hello: it is there, and this request is what takes long.
        throw new KastenError("Authorization" in headers ? "slow" : "closed", `KastenFlow took more than ${TIMEOUT_MS / 1000} seconds to answer.`);
      }
      throw new KastenError("closed", `KastenFlow did not answer at 127.0.0.1:${this.port}. Open KastenFlow, and in Settings → Browser turn the extension on and check the port.`);
    }
    let answer: unknown = null;
    try {
      answer = await response.json();
    } catch {
      // A reply that is not JSON is not Kasten's.
    }
    return { response, answer };
  }

  /** Trades a pairing code for a token. `label` names this browser in Kasten's list. */
  async pair(code: string, label: string): Promise<Paired> {
    const { token, id, vault } = await this.call("/v1/pair", { code: code.trim(), label });
    if (!text(token)) throw notKasten(200);
    return { token, id: text(id) ? id : "", vault: text(vault) ? vault : "" };
  }

  /** The places a capture can go; with `page`, the pages that have these words in their title, or are at this path. */
  async targets(page = ""): Promise<Targets> {
    // Not a GET: the browser puts no Origin on one, and Kasten answers only an extension's.
    return placesIn(await this.call(page ? `/v1/targets?page=${encodeURIComponent(page)}` : "/v1/targets"));
  }

  /** Keeps a capture. `clip` names it, so that Kasten knows it when it is sent once more. */
  async capture(request: CaptureRequest, clip?: string): Promise<Saved> {
    const { pdf, ...rest } = request;
    if (pdf) return this.keepPdf(rest, clip);
    return savedIn(await this.newer(rest.png === undefined ? "/v1/capture" : "/v1/picture", rest, clip));
  }

  /** Has Kasten fetch a PDF, and asks until it is there: a big one takes longer than one answer may. */
  private async keepPdf({ url, title }: CaptureRequest, clip?: string): Promise<Saved> {
    for (let asked = 0; asked < PDF_ASKS; asked++) {
      const answer = await this.newer("/v1/pdf", { url, title }, clip);
      if (answer["fetching"] !== true) return savedIn(answer);
    }
    throw new KastenError("slow", "KastenFlow is still fetching that PDF.");
  }

  /** `call`, on a route that an older Kasten does not have. */
  private async newer(path: string, body: unknown, clip?: string): Promise<Record<string, unknown>> {
    try {
      return await this.call(path, body, clip);
    } catch (error) {
      if (path !== "/v1/capture" && error instanceof KastenError && error.status === 404) throw new KastenError("invalid", "This KastenFlow is too old for that. Update it, then try again.", 404);
      throw error;
    }
  }
}
