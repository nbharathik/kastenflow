// The few calls the viewer makes to GitHub. The token goes in one header and
// nowhere else; every answer is asked for afresh and kept out of the
// browser's own cache, which signing out could not empty.

import { GitHubError } from "./errors";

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

  /** Whether any commit on the branch ever had this file: then it was sent, even if the computer has moved it since. */
  async wasSent(repo: Repo, branch: string, file: string): Promise<boolean> {
    const answer = await this.call(`/repos/${path(repo.owner, repo.name)}/commits?path=${encodeURIComponent(file)}&sha=${encodeURIComponent(branch)}&per_page=1`);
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

  async hasBranch(repo: Repo, branch: string): Promise<boolean> {
    try {
      await this.call(`/repos/${path(repo.owner, repo.name)}/branches/${encodeURIComponent(branch)}`);
      return true;
    } catch (error) {
      if (error instanceof GitHubError && error.trouble === "missing") return false;
      throw error;
    }
  }

  /** Whether the token may write. It stores an empty text that belongs to no file and no commit, the only way to ask without changing anything. */
  async mayWrite(repo: Repo): Promise<boolean> {
    try {
      await this.call(`/repos/${path(repo.owner, repo.name)}/git/blobs`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content: "", encoding: "utf-8" }) });
      return true;
    } catch (error) {
      if (error instanceof GitHubError && (error.trouble === "forbidden" || error.trouble === "missing")) return false;
      throw error;
    }
  }

  private async call(address: string, init: RequestInit = {}): Promise<Response> {
    const now = this.options.now ?? Date.now;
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
    if (left !== null) this.allowance = { left: Number(left), resets };
    if (answer.ok || answer.status === 304) return answer;
    const later = Number(answer.headers.get("retry-after") ?? 0) * 1000;
    if (answer.status === 429 || (answer.status === 403 && (left === "0" || later > 0))) {
      throw new GitHubError("wait", later > 0 ? now() + later : Math.max(resets, now() + 60_000));
    }
    throw new GitHubError(await troubleIn(answer));
  }
}

async function troubleIn(answer: Response) {
  if (answer.status === 401) return "token";
  if (answer.status === 403) return "forbidden";
  // An empty repository has no branch yet, and says 409 when it is read.
  if (answer.status === 404) return "missing";
  if (answer.status === 409) return "conflict";
  if (answer.status === 422) {
    const { message } = (await answer.json().catch(() => ({}))) as { message?: string };
    return /sha/i.test(message ?? "") ? "exists" : "odd";
  }
  return answer.status >= 500 ? "server" : "odd";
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
