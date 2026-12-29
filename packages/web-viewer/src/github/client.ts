// The few calls the viewer makes to GitHub. The token goes in one header and
// nowhere else; every answer is asked for afresh and kept out of the
// browser's own cache, which signing out could not empty.

import { GitHubError, troubleOf, type Trouble } from "./errors";

export const API = "https://api.github.com";

export interface Repo {
  owner: string;
  name: string;
}

export interface Entry {
  path: string;
  sha: string;
  size: number;
}

export interface TreeAnswer {
  /** Null when nothing changed since `etag`. */
  entries: Entry[] | null;
  etag: string;
}

export interface RepoInfo extends Repo {
  private: boolean;
  defaultBranch: string;
}

/** The least time to wait when GitHub asks to slow down and does not say for how long. */
const LEAST_WAIT = 60_000;

/** What is left of GitHub's hourly limit, from the last answer. */
export interface Allowance {
  left: number;
  resets: number;
}

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

interface Options {
  token: string;
  fetch: Fetch;
  now?: () => number;
}

interface TreeItem {
  path?: unknown;
  type?: unknown;
  sha?: unknown;
  size?: unknown;
}

const path = (...parts: string[]) => parts.map(encodeURIComponent).join("/");
const filePath = (file: string) => file.split("/").map(encodeURIComponent).join("/");

export class GitHub {
  allowance: Allowance = { left: Infinity, resets: 0 };

  constructor(private readonly options: Options) {}

  /** Every file on a branch. `etag` is the answer it had before: GitHub then says "same" and does not count the request. */
  async tree(repo: Repo, branch: string, etag = ""): Promise<TreeAnswer> {
    const answer = await this.call(`/repos/${path(repo.owner, repo.name)}/git/trees/${encodeURIComponent(branch)}?recursive=1`, etag ? { headers: { "If-None-Match": etag } } : {});
    if (answer.status === 304) return { entries: null, etag };
    const { tree, truncated, sha } = (await json(answer)) as { tree?: TreeItem[]; truncated?: boolean; sha?: string };
    if (!Array.isArray(tree)) throw new GitHubError("odd");
    return { entries: truncated && sha ? await this.walk(repo, sha) : filesIn(tree, ""), etag: answer.headers.get("etag") ?? "" };
  }

  /** A vault too large for one answer, folder by folder. Folders nobody will see are not asked for. */
  private async walk(repo: Repo, root: string): Promise<Entry[]> {
    const out: Entry[] = [];
    const folders = [{ sha: root, prefix: "", whole: false }];
    for (let folder = folders.pop(); folder; folder = folders.pop()) {
      const answer = await this.call(`/repos/${path(repo.owner, repo.name)}/git/trees/${folder.sha}${folder.whole ? "?recursive=1" : ""}`);
      const { tree = [], truncated } = (await json(answer)) as { tree?: TreeItem[]; truncated?: boolean };
      if (folder.whole && truncated) {
        folders.push({ ...folder, whole: false });
        continue;
      }
      out.push(...filesIn(tree, folder.prefix));
      if (folder.whole) continue;
      for (const item of tree) {
        const name = String(item.path);
        if (item.type === "tree" && !name.startsWith(".") && name !== "node_modules") folders.push({ sha: String(item.sha), prefix: `${folder.prefix}${name}/`, whole: true });
      }
    }
    return out;
  }

  async text(repo: Repo, sha: string): Promise<string> {
    return new TextDecoder().decode(await this.bytes(repo, sha));
  }

  async bytes(repo: Repo, sha: string): Promise<ArrayBuffer> {
    const answer = await this.call(`/repos/${path(repo.owner, repo.name)}/git/blobs/${encodeURIComponent(sha)}`, { headers: { Accept: "application/vnd.github.raw+json" } });
    try {
      return await answer.arrayBuffer();
    } catch {
      throw new GitHubError("offline");
    }
  }

  /**
   * The texts of many files in one request, by hash. A first visit reads
   * thousands of notes, and one request for each would use up the hour. Only
   * texts that match their hash to the letter are given; the rest have to be
   * asked for one by one.
   */
  async texts(repo: Repo, shas: readonly string[]): Promise<Map<string, string>> {
    const asked = shas.filter((sha) => /^[0-9a-f]{40,64}$/.test(sha));
    const parts = asked.map((sha, i) => `f${i}:object(oid:"${sha}"){...on Blob{text isTruncated}}`);
    const answer = await this.call("/graphql", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: `query($owner:String!,$name:String!){repository(owner:$owner,name:$name){${parts.join(" ")}}}`, variables: { owner: repo.owner, name: repo.name } }),
    });
    const { data, errors } = (await json(answer)) as { data?: { repository?: Record<string, { text?: string | null; isTruncated?: boolean } | null> | null }; errors?: { type?: string; message?: string }[] };
    const least = this.now() + LEAST_WAIT;
    // The hour's limit is told by its name or by the count; being too quick only by words, and then the hour's end says nothing.
    const usedUp = answer.headers.get("x-ratelimit-remaining") === "0" || errors?.some((error) => error.type === "RATE_LIMITED");
    if (errors?.some((error) => error.type === "RATE_LIMITED" || slowDown(error.message))) throw new GitHubError("wait", usedUp ? Math.max(least, Number(answer.headers.get("x-ratelimit-reset") ?? 0) * 1000) : least);
    const files = data?.repository;
    if (!files) throw new GitHubError("odd");
    const out = new Map<string, string>();
    await Promise.all(
      asked.map(async (sha, i) => {
        const file = files[`f${i}`];
        if (typeof file?.text === "string" && !file.isTruncated && (await gitHash(file.text, sha.length)) === sha) out.set(sha, file.text);
      }),
    );
    return out;
  }

  /** Adds a new file in a commit of its own. It never replaces one: without the old file's hash GitHub refuses. */
  async addFile(repo: Repo, branch: string, file: string, text: string, message: string): Promise<string> {
    const answer = await this.call(`/repos/${path(repo.owner, repo.name)}/contents/${filePath(file)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, content: base64(text), branch }),
    });
    const { content } = (await json(answer)) as { content?: { sha?: string } };
    return content?.sha ?? "";
  }

  /** Whether any commit on the branch ever had this file: then it was sent, even if the computer has moved it since. A branch that is gone has none. */
  async wasSent(repo: Repo, branch: string, file: string): Promise<boolean> {
    const answer = await unlessMissing(this.call(`/repos/${path(repo.owner, repo.name)}/commits?path=${encodeURIComponent(file)}&sha=${encodeURIComponent(branch)}&per_page=1`));
    if (!answer) return false;
    const commits = await json(answer);
    return Array.isArray(commits) && commits.length > 0;
  }

  async repository(repo: Repo): Promise<RepoInfo> {
    return repoOf(await json(await this.call(`/repos/${path(repo.owner, repo.name)}`)));
  }

  /** The repositories the token opens, private ones first. */
  async repositories(): Promise<RepoInfo[]> {
    const list = await json(await this.call("/user/repos?per_page=100&sort=pushed"));
    return Array.isArray(list) ? list.map(repoOf).sort((a, b) => Number(b.private) - Number(a.private)) : [];
  }

  /** Whether there is a branch of this name. Asked for one that was renamed, GitHub answers with the new one, which files cannot be read by the old name from. */
  async hasBranch(repo: Repo, branch: string): Promise<boolean> {
    const answer = await unlessMissing(this.call(`/repos/${path(repo.owner, repo.name)}/branches/${encodeURIComponent(branch)}`));
    return answer !== null && ((await json(answer)) as { name?: unknown }).name === branch;
  }

  /** Whether a branch holds a vault: the desktop app keeps its settings for one in `.kasten`. */
  async holdsVault(repo: Repo, branch: string): Promise<boolean> {
    const answer = await unlessMissing(this.call(`/repos/${path(repo.owner, repo.name)}/git/trees/${encodeURIComponent(branch)}`));
    if (!answer) return false;
    const { tree } = (await json(answer)) as { tree?: TreeItem[] };
    return Array.isArray(tree) && tree.some((item) => item.type === "tree" && item.path === ".kasten");
  }

  /** Whether the token may write. It stores an empty text that belongs to no file and no commit, the only way to ask without changing anything. */
  async mayWrite(repo: Repo): Promise<boolean> {
    try {
      await this.call(`/repos/${path(repo.owner, repo.name)}/git/blobs`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content: "", encoding: "utf-8" }) });
      return true;
    } catch (error) {
      const trouble = troubleOf(error);
      if (trouble === "forbidden" || trouble === "missing") return false;
      // GitHub looks at the permission first, so whatever it finds wrong with the text itself is a yes.
      if (trouble === "odd" || trouble === "conflict" || trouble === "refused") return true;
      throw error;
    }
  }

  private now(): number {
    return (this.options.now ?? Date.now)();
  }

  private async call(address: string, init: RequestInit = {}): Promise<Response> {
    let answer: Response;
    try {
      answer = await this.options.fetch(API + address, {
        ...init,
        headers: { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", ...(init.headers as Record<string, string>), Authorization: `Bearer ${this.options.token}` },
        cache: "no-store",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        redirect: "follow",
      });
    } catch {
      throw new GitHubError("offline");
    }
    const left = answer.headers.get("x-ratelimit-remaining");
    const resets = Number(answer.headers.get("x-ratelimit-reset") ?? 0) * 1000;
    // Asking for many files at once is counted by itself.
    if (left !== null && address !== "/graphql") this.allowance = { left: Number(left), resets };
    if (answer.ok || answer.status === 304) return answer;
    const message = await messageOf(answer);
    const later = Number(answer.headers.get("retry-after") ?? 0) * 1000;
    // Asked to slow down, GitHub may say so in words alone, with requests of the hour still left.
    if (answer.status === 429 || (answer.status === 403 && (left === "0" || later > 0 || slowDown(message)))) {
      throw new GitHubError("wait", later > 0 ? this.now() + later : Math.max(left === "0" ? resets : 0, this.now() + LEAST_WAIT));
    }
    throw new GitHubError(troubleIn(answer.status, message));
  }
}

const slowDown = (message = ""): boolean => /rate limit|abuse detection|number of login attempts/i.test(message);

/** What a request brings, or null when there is nothing of that name. */
async function unlessMissing(asked: Promise<Response>): Promise<Response | null> {
  try {
    return await asked;
  } catch (error) {
    if (troubleOf(error) === "missing") return null;
    throw error;
  }
}

/** Words of a rule that will say no each time: against secrets in files, or for changes by pull request only. */
const RULE = /rule violation|protected branch|through a pull request|required status check/i;

async function messageOf(answer: Response): Promise<string> {
  const { message } = (await answer.json().catch(() => ({}))) as { message?: unknown };
  return typeof message === "string" ? message : "";
}

function troubleIn(status: number, message: string): Trouble {
  if (status === 401) return "token";
  if (status === 403) return "forbidden";
  // An empty repository has no branch yet, and says 409 when it is read.
  if (status === 404 || (status === 409 && /repository is empty/i.test(message))) return "missing";
  if ((status === 409 || status === 422) && RULE.test(message)) return "refused";
  if (status === 409) return "conflict";
  if (status === 422) return /\bsha\b.*wasn't supplied/i.test(message) ? "exists" : "odd";
  return status >= 500 ? "server" : "odd";
}

async function json(answer: Response): Promise<unknown> {
  try {
    return (await answer.json()) as unknown;
  } catch {
    // Cut off on the way.
    throw new GitHubError("offline");
  }
}

const filesIn = (tree: TreeItem[], prefix: string): Entry[] =>
  tree.filter((item) => item.type === "blob").map((item) => ({ path: prefix + String(item.path), sha: String(item.sha), size: Number(item.size ?? 0) }));

function repoOf(value: unknown): RepoInfo {
  const repo = (value ?? {}) as { name?: string; private?: boolean; default_branch?: string; owner?: { login?: string } };
  if (!repo.name || !repo.owner?.login) throw new GitHubError("odd");
  return { owner: repo.owner.login, name: repo.name, private: repo.private === true, defaultBranch: repo.default_branch ?? "main" };
}

function base64(text: string): string {
  let bytes = "";
  for (const byte of new TextEncoder().encode(text)) bytes += String.fromCharCode(byte);
  return btoa(bytes);
}

/** The hash Git names a file by. */
export async function gitHash(text: string, length = 40): Promise<string> {
  const body = new TextEncoder().encode(text);
  const head = new TextEncoder().encode(`blob ${body.length}\0`);
  const whole = new Uint8Array(head.length + body.length);
  whole.set(head);
  whole.set(body, head.length);
  const digest = await crypto.subtle.digest(length === 64 ? "SHA-256" : "SHA-1", whole);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
