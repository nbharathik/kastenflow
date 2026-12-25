// What a person pastes when they sign in, looked over before it is used.

import type { Repo } from "./client";

export type TokenCheck = { ok: true; token: string } | { ok: false; why: string };

/** A pasted token, or why it is not one to use here. */
export function checkToken(pasted: string): TokenCheck {
  const token = pasted.replace(/\s+/g, "");
  if (!token) return { ok: false, why: "Paste your token first." };
  if (/^github_pat_[A-Za-z0-9_]{20,}$/.test(token)) return { ok: true, token };
  if (/^gh[a-z]_/.test(token)) return { ok: false, why: "This is a classic token, which opens every repository you have. Make a fine-grained one for this repository only." };
  if (/^[0-9a-f]{40}$/i.test(token)) return { ok: false, why: "This is an old kind of token, which opens every repository you have. Make a fine-grained one for this repository only." };
  return { ok: false, why: "This does not look like a fine-grained token. It starts with github_pat_ and GitHub shows it once, right after you make it." };
}

/** `owner/name` out of what was typed or pasted: that, or the repository's address. */
export function parseRepo(typed: string): Repo | null {
  const text = typed
    .trim()
    .replace(/^(?:https?:\/\/)?(?:www\.)?github\.com\//i, "")
    .replace(/^git@github\.com:/i, "");
  // An underscore stands in the names of accounts a company manages.
  const match = /^([A-Za-z0-9](?:[A-Za-z0-9_-]{0,38}))\/([A-Za-z0-9._-]{1,100})(?:[/?#].*)?$/.exec(text);
  if (!match) return null;
  const name = match[2]!.replace(/\.git$/i, "");
  return name && name !== "." && name !== ".." ? { owner: match[1]!, name } : null;
}
