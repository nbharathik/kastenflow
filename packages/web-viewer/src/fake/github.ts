// A stand-in for GitHub that lives in memory: the few calls the viewer makes,
// over a set of files. The tests use it, and so does "Look around with sample
// notes", so nothing of either ever leaves the machine.

export interface FakeOptions {
  owner?: string;
  name?: string;
  /** The one the notes are on. */
  branch?: string;
  /** The repository's default one. */
  defaultBranch?: string;
  token?: string;
  private?: boolean;
  /** Requests an hour. */
  limit?: number;
  now?: () => number;
}

/** What the next matching request meets instead of an answer. */
export interface Fault {
  /** Part of "GET /repos/…". */
  on?: string | RegExp;
  /** How many requests it lasts; one unless said. */
  times?: number;
  status?: number;
  headers?: Record<string, string>;
  message?: string;
  /** The request never arrives. */
  offline?: boolean;
  /** The request is carried out and its answer lost on the way back. */
  lost?: boolean;
}

export class FakeGitHub {
  readonly files = new Map<string, Uint8Array>();
  /** Every commit, the newest last. */
  readonly commits: { path: string; message: string; removed?: boolean }[] = [];
  /** "GET /repos/…" for every request that arrived. */
  readonly log: string[] = [];
  readonly headers: Record<string, string>[] = [];
  writable = true;
  offline = false;
  truncate = false;
  /** Branches beside the one with the notes, which hold a read-me and nothing else. */
  readonly others = new Set<string>();
  /** Old names of the branch with the notes: GitHub leads from them to the new one, but reads no files by them. */
  readonly oldNames = new Set<string>();
  left: number;
  resets: number;
  private readonly blobs = new Map<string, Uint8Array>();
  private readonly shas = new Map<Uint8Array, string>();
  private readonly folders = new Map<string, string>();
  private faults: Fault[] = [];
  private version = 0;
  readonly options: Required<FakeOptions>;

  constructor(files: Record<string, string | Uint8Array> = {}, options: FakeOptions = {}) {
    this.options = { owner: "sam", name: "notes", branch: "main", defaultBranch: "main", token: "github_pat_sample", private: true, limit: 5000, now: Date.now, ...options };
    this.left = this.options.limit;
    this.resets = this.options.now() + 3_600_000;
    for (const [path, content] of Object.entries(files)) this.set(path, content);
  }

  set(path: string, content: string | Uint8Array): void {
    this.files.set(path, typeof content === "string" ? new TextEncoder().encode(content) : content);
    this.commits.push({ path, message: "" });
    this.version++;
  }

  remove(path: string): void {
    this.files.delete(path);
    this.commits.push({ path, message: "", removed: true });
    this.version++;
  }

  read(path: string): string | undefined {
    const bytes = this.files.get(path);
    return bytes && new TextDecoder().decode(bytes);
  }

  fail(fault: Fault): void {
    this.faults.push({ times: 1, ...fault });
  }

  readonly fetch = async (url: string, init: RequestInit = {}): Promise<Response> => {
    await Promise.resolve();
    const { pathname, searchParams, origin } = new URL(url);
    if (origin !== "https://api.github.com") throw new TypeError("The sample GitHub answers only for api.github.com");
    const method = init.method ?? "GET";
    const line = `${method} ${pathname}`;
    const fault = this.faults.find((f) => (f.times ?? 0) > 0 && (f.on === undefined || (typeof f.on === "string" ? line.includes(f.on) : f.on.test(line))));
    if (fault) fault.times!--;
    if (this.offline || fault?.offline) throw new TypeError("Failed to fetch");
    this.log.push(line);
    const headers = Object.fromEntries(new Headers(init.headers).entries());
    this.headers.push(headers);
    if (fault?.status) return this.answer(fault.status, { message: fault.message ?? "" }, fault.headers);
    const answer = await this.route(method, pathname, searchParams, headers, init);
    if (fault?.lost) throw new TypeError("Failed to fetch");
    return answer;
  };

  private async route(method: string, address: string, query: URLSearchParams, headers: Record<string, string>, init: RequestInit): Promise<Response> {
    const { owner, name, branch, token } = this.options;
    if (headers.authorization !== `Bearer ${token}`) return this.answer(401, { message: "Bad credentials" });
    if (this.options.now() >= this.resets) {
      this.left = this.options.limit;
      this.resets = this.options.now() + 3_600_000;
    }
    if (this.left <= 0) return this.answer(403, { message: "API rate limit exceeded" });
    const repo = { name, private: this.options.private, default_branch: this.options.defaultBranch, owner: { login: owner } };
    if (address === "/user/repos") return this.counted(200, [repo]);
    if (address === "/graphql") return this.many(String(init.body));
    const base = `/repos/${owner}/${name}`;
    if (address.toLowerCase() !== base.toLowerCase() && !address.toLowerCase().startsWith(`${base}/`.toLowerCase())) return this.counted(404, { message: "Not Found" });
    const parts = address.slice(base.length + 1).split("/").map(decodeURIComponent);
    const known = (given: string | null | undefined) => given === branch;
    if (parts[0] === "") return this.counted(200, repo);
    if (parts[0] === "branches") {
      // One part, as a slash in the name comes encoded.
      const asked = parts[1]!;
      if (this.others.has(asked)) return this.counted(200, { name: asked });
      return known(asked) || this.oldNames.has(asked) ? this.counted(200, { name: branch }) : this.counted(404, { message: "Branch not found" });
    }
    if (parts[0] === "git" && parts[1] === "trees") return this.tree(parts.slice(2).join("/"), query.has("recursive"), headers["if-none-match"]);
    if (parts[0] === "git" && parts[1] === "blobs") {
      if (method === "POST") return this.writable ? this.counted(201, { sha: "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391" }) : this.counted(403, { message: "Resource not accessible by personal access token" });
      await this.hashes();
      const bytes = this.blobs.get(parts[2] ?? "");
      return bytes ? this.counted(200, bytes) : this.counted(404, { message: "Not Found" });
    }
    if (parts[0] === "commits") {
      if (!known(query.get("sha"))) return this.counted(404, { message: "Not Found" });
      return this.counted(200, this.commits.filter((c) => c.path === query.get("path")).reverse().slice(0, 1).map((c) => ({ commit: { message: c.message } })));
    }
    if (parts[0] === "contents" && method === "PUT") {
      if (!this.writable) return this.counted(403, { message: "Resource not accessible by personal access token" });
      const { message, content, branch: to } = JSON.parse(String(init.body)) as { message: string; content: string; branch: string };
      const path = parts.slice(1).join("/");
      if (!known(to)) return this.counted(404, { message: `Branch ${to} not found` });
      if (this.files.has(path)) return this.counted(422, { message: 'Invalid request.\n\n"sha" wasn\'t supplied.' });
      const bytes = Uint8Array.from(atob(content), (c) => c.charCodeAt(0));
      this.files.set(path, bytes);
      this.commits.push({ path, message });
      this.version++;
      return this.counted(201, { content: { path, sha: await this.hash(bytes) } });
    }
    return this.counted(404, { message: "Not Found" });
  }

  /** Many files in one request; `bulk` false is a GitHub that will not. */
  bulk = true;

  private async many(body: string): Promise<Response> {
    if (!this.bulk) return this.answer(403, { message: "Resource not accessible by personal access token" });
    await this.hashes();
    const { query, variables } = JSON.parse(body) as { query: string; variables: { owner: string; name: string } };
    if (variables.owner !== this.options.owner || variables.name !== this.options.name) return this.answer(200, { data: { repository: null }, errors: [{ type: "NOT_FOUND" }] });
    const repository: Record<string, unknown> = {};
    for (const [, alias, sha] of query.matchAll(/(f\d+):object\(oid:"([0-9a-f]+)"\)/g)) {
      const bytes = this.blobs.get(sha!);
      const text = bytes && new TextDecoder().decode(bytes);
      repository[alias!] = bytes ? { text: text!.includes("\ufffd") ? null : text!.slice(0, 500_000), isTruncated: text!.length > 500_000 } : null;
    }
    return this.answer(200, { data: { repository } });
  }

  private async tree(ref: string, recursive: boolean, etag: string | undefined): Promise<Response> {
    if (this.others.has(ref)) return this.counted(200, { sha: "other", tree: [{ path: "README.md", type: "blob", sha: "0", size: 1 }], truncated: false });
    const folder = ref === this.options.branch ? "" : this.folders.get(ref);
    if (folder === undefined) return this.counted(404, { message: "Not Found" });
    const now = `W/"${this.version}-${ref}"`;
    // An answer that says "nothing changed" does not count.
    if (etag === now) return new Response(null, { status: 304, headers: { ...this.limits(), etag: now } });
    await this.hashes();
    const tree: { path: string; type: string; sha: string; size?: number }[] = [];
    const seen = new Set<string>();
    for (const [path, bytes] of this.files) {
      if (!path.startsWith(folder)) continue;
      const parts = path.slice(folder.length).split("/");
      for (let i = 1; i < (recursive ? parts.length : Math.min(parts.length, 2)); i++) {
        const inner = parts.slice(0, i).join("/");
        if (seen.has(inner)) continue;
        seen.add(inner);
        const sha = `folder${[...`${folder}${inner}/`].map((c) => c.charCodeAt(0).toString(16)).join("")}`;
        this.folders.set(sha, `${folder}${inner}/`);
        tree.push({ path: inner, type: "tree", sha });
      }
      if (recursive || parts.length === 1) tree.push({ path: parts.join("/"), type: "blob", sha: this.shas.get(bytes)!, size: bytes.length });
    }
    const root = `folderroot`;
    this.folders.set(root, "");
    const cut = this.truncate && recursive && folder === "";
    return this.counted(200, { sha: folder === "" ? root : ref, tree: cut ? tree.slice(0, 1) : tree, truncated: cut }, { etag: now });
  }

  private async hashes(): Promise<void> {
    for (const bytes of this.files.values()) if (!this.shas.has(bytes)) await this.hash(bytes);
  }

  /** The hash Git gives a file. */
  private async hash(bytes: Uint8Array): Promise<string> {
    const known = this.shas.get(bytes);
    if (known) return known;
    const head = new TextEncoder().encode(`blob ${bytes.length}\0`);
    const whole = new Uint8Array(head.length + bytes.length);
    whole.set(head);
    whole.set(bytes, head.length);
    const sha = [...new Uint8Array(await crypto.subtle.digest("SHA-1", whole))].map((b) => b.toString(16).padStart(2, "0")).join("");
    this.shas.set(bytes, sha);
    this.blobs.set(sha, bytes);
    return sha;
  }

  private counted(status: number, body: unknown, headers: Record<string, string> = {}): Response {
    this.left--;
    return this.answer(status, body, headers);
  }

  private answer(status: number, body: unknown, headers: Record<string, string> = {}): Response {
    const raw = body instanceof Uint8Array;
    return new Response(raw ? (body.slice() as Uint8Array<ArrayBuffer>) : JSON.stringify(body), { status, headers: { ...this.limits(), "content-type": raw ? "application/octet-stream" : "application/json", ...headers } });
  }

  private limits(): Record<string, string> {
    return { "x-ratelimit-remaining": String(this.left), "x-ratelimit-reset": String(Math.ceil(this.resets / 1000)) };
  }
}
