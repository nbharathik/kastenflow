// The desktop app's commands for published pages. In the browser preview a
// stand-in answers from the sample vault and sends nothing anywhere.

import { invoke } from "@tauri-apps/api/core";

import { inTauri } from "../../lib/api";
import type { Published, PublishAccount, PublishAsk, PublishedItem, PublishSend, PublishSource, SiteLive, SiteSetup } from "./types";

export interface PublishApi {
  /** What may leave the vault for this page, project or deck. */
  source(ask: PublishAsk): Promise<PublishSource>;
  /** All that is published, next to what the vault holds now. */
  published(): Promise<Published>;
  account(): Promise<PublishAccount>;
  /** Makes a private repository for the published pages and turns its site on. */
  createSite(name: string): Promise<SiteSetup>;
  /** Takes an empty repository of the person's own, `owner/name`. */
  useSite(repo: string): Promise<SiteSetup>;
  /** Makes the site's repository public: only once the person has said so. */
  makePublic(repo: string): Promise<SiteSetup>;
  /** Looks again, after the person turned the site on at GitHub. */
  again(repo: string): Promise<SiteSetup>;
  send(send: PublishSend): Promise<PublishedItem>;
  takeBack(id: string): Promise<void>;
  live(): Promise<SiteLive>;
}

const desktop: PublishApi = {
  source: (ask) => invoke<PublishSource>("publish_source", { ask }),
  published: () => invoke<Published>("published"),
  account: () => invoke<PublishAccount>("publish_account"),
  createSite: (name) => invoke<SiteSetup>("publish_site_create", { name }),
  useSite: (repo) => invoke<SiteSetup>("publish_site_use", { repo }),
  makePublic: (repo) => invoke<SiteSetup>("publish_site_public", { repo }),
  again: (repo) => invoke<SiteSetup>("publish_site_again", { repo }),
  send: (send) => invoke<PublishedItem>("publish_send", { send }),
  takeBack: (id) => invoke<void>("publish_take_back", { id }),
  live: () => invoke<SiteLive>("publish_live"),
};

let forced: PublishApi | null = null;

/** Tests: answers with `api`; null goes back to the usual one. */
export function setPublishApi(api: PublishApi | null): void {
  forced = api;
}

export async function publishApi(): Promise<PublishApi> {
  if (forced) return forced;
  return inTauri() ? desktop : (await import("./preview-api")).previewApi;
}

export type Trouble = { kind: string; message: string };

/** A failed command as its kind and its one plain sentence. */
export function troubleOf(err: unknown): Trouble {
  if (typeof err === "object" && err !== null && typeof (err as Trouble).message === "string") return { kind: typeof (err as Trouble).kind === "string" ? (err as Trouble).kind : "other", message: (err as Trouble).message };
  return { kind: "other", message: typeof err === "string" && err ? err : "Something went wrong. Try again in a moment" };
}
