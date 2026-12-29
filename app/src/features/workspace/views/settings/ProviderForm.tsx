// Adding or changing an AI provider. A new one takes three things: the
// service, its key, and a model. The name and address follow from the service
// and wait under More, which opens by itself when one of them needs a look.
// The models are listed as soon as there is something to ask with, and the
// connection can be tested before anything is saved. The key goes to the
// system keychain through the backend and never comes back: the form says only
// whether one is stored. A key typed here is sent with a model list or a test
// only for that request, and only to the service it was typed for.

import { useId, useRef, useState } from "react";

import { useChat } from "../../../chat/store";
import type { KeyedProvider, ProviderCheck, ProviderKind } from "../../../chat/types";
import { leavesOnEscape, useDraft } from "./drafts";
import { Segmented } from "./parts";
import { CheckResult } from "./providers/CheckResult";
import { Field } from "./providers/Field";
import { KeyField } from "./providers/KeyField";
import { ModelInput } from "./providers/ModelField";
import { offered, suggested } from "./providers/models";
import { More } from "./providers/More";
import { freeName, presetById, presetOf, type PresetId } from "./providers/presets";
import { problemOf } from "./providers/problem";
import { ServicePicker } from "./providers/ServicePicker";
import { Words } from "../../../../ui/Words";
import { useModels } from "./providers/use-models";
import { hostOf, isUrl, sameServer, whereLine } from "./providers/where";

const DEFAULT_URLS: Record<ProviderKind, string> = { anthropic: "https://api.anthropic.com", openai: "https://api.openai.com/v1" };

const KINDS: { id: ProviderKind; label: string }[] = [
  { id: "openai", label: "OpenAI-compatible" },
  { id: "anthropic", label: "Anthropic" },
];

/** How long a typed key rests before it is used to list the models. */
const KEY_REST_MS = 600;
/** The arrows may pass by a service on the way to another. */
const SERVICE_REST_MS = 250;
/** Shorter than any service's key: still being typed. */
const KEY_LENGTH = 8;

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
/** Whether a refusal is about the key, so it is said beside it. */
const aboutKey = (reason: string) => /\bkey\b/i.test(reason);

interface Props {
  /** The provider to change; null for a new one. */
  provider: KeyedProvider | null;
  /** Names other providers have. */
  taken: string[];
  onDone(): void;
}

export function ProviderForm({ provider, taken, onDone }: Props) {
  const [preset, setPreset] = useState<PresetId>(provider ? presetOf(provider.kind, provider.baseUrl).id : "anthropic");
  const [kind, setKind] = useState<ProviderKind>(provider?.kind ?? "anthropic");
  const [baseUrl, setBaseUrl] = useState(provider?.baseUrl ?? DEFAULT_URLS.anthropic);
  // A name you typed stays when the service changes; until then it follows it.
  const [typedName, setTypedName] = useState<string | null>(provider?.name ?? null);
  const [model, setModel] = useState(provider?.model ?? "");
  const [key, setKey] = useState("");
  const [more, setMore] = useState(preset === "custom");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [check, setCheck] = useState<{ asked: string; result: ProviderCheck } | null>(null);
  // Nothing is said to be missing before the person tried to save, or left an address half typed.
  const [tried, setTried] = useState(false);
  const [leftUrl, setLeftUrl] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  /** What was typed for the services passed by: a key goes only to the service it was typed for. */
  const passed = useRef<Partial<Record<PresetId, { key: string; model: string; baseUrl: string; kind: ProviderKind }>>>({});
  /** The address in the form when the key was typed. */
  const [keyFor, setKeyFor] = useState("");
  const why = useId();

  const service = presetById(preset);
  const name = typedName ?? freeName(preset === "custom" ? hostOf(baseUrl) || "My server" : service.label, taken);
  const stored = !provider?.hasKey ? null : sameServer(provider.baseUrl, baseUrl) ? "here" : "before";
  const keyed = key.trim() !== "" || stored === "here";

  useDraft(
    key.trim() !== "" || model !== (provider?.model ?? "") || (provider ? baseUrl !== provider.baseUrl || kind !== provider.kind : typedName !== null || (preset === "custom" && baseUrl.trim() !== "")),
  );

  const problem = problemOf({ name, baseUrl, model, key, service, saved: Boolean(provider), taken });
  const said = problem && (tried || (problem.at === "name" && typedName !== null) || (problem.at === "address" && leftUrl)) ? problem : null;
  const moreOpen = more || said?.at === "name" || said?.at === "address";

  const draft = () => ({ name: name.trim() || service.label, kind, baseUrl: baseUrl.trim(), model: model.trim() });
  const typedKey = () => key.trim() || null;
  // What a model list and a test depend on: a new address or key asks again.
  const source = `${kind}|${baseUrl.trim()}|${key.trim() || (stored === "here" ? "stored" : "")}`;
  const asked = `${source}|${model.trim()}`;

  const [first] = useState(source);
  // A key typed for one server is not sent to another by itself, only when the person asks, tests or saves.
  const keyFits = !key.trim() || !isUrl(keyFor) || sameServer(keyFor, baseUrl);
  // An address being typed is never asked by itself: only once it is left.
  const auto = !keyFits ? null : service.group === "here" ? (key.trim() ? KEY_REST_MS : SERVICE_REST_MS) : service.group === "key" && key.trim().length >= KEY_LENGTH ? KEY_REST_MS : null;
  const listing = useModels({
    source,
    auto,
    settled: provider && service.group !== "here" ? first : null,
    list: async () => offered(await useChat.getState().ensure().listProviderModels(draft(), typedKey())),
  });
  const canList = isUrl(baseUrl) && (service.group !== "key" || keyed);
  const leave = () => {
    if (canList && keyFits) listing.askOnce();
  };

  // Servers here rarely want a key, so its field is not in the way.
  const keyFirst = service.group !== "here" || stored !== null;
  const refused = keyFirst && keyed && listing.error && aboutKey(listing.error) ? listing.error : null;

  const pickService = (id: PresetId) => {
    passed.current[preset] = { key, model, baseUrl, kind };
    const next = presetById(id);
    const before = passed.current[id];
    setPreset(id);
    setKey(before?.key ?? "");
    setModel(before?.model ?? "");
    setTried(false);
    setLeftUrl(false);
    setMore(id === "custom");
    // A service's own address is no start for your own server.
    const address = id === "custom" ? (before?.baseUrl ?? "") : next.baseUrl;
    setBaseUrl(address);
    setKeyFor(address);
    setKind((id === "custom" && before?.kind) || next.kind);
  };

  const changeUrl = (url: string) => {
    setBaseUrl(url);
    setPreset(presetOf(kind, url).id);
    // The service it was may be left with this: what is being typed stays in sight.
    setMore(true);
  };

  const test = async () => {
    setChecking(true);
    setCheck(null);
    const current = draft();
    try {
      setCheck({ asked, result: await useChat.getState().ensure().testProviderDraft(current, typedKey()) });
    } catch (err) {
      setCheck({ asked, result: { ok: false, model: current.model, millis: 0, reply: "", message: message(err) } });
    } finally {
      setChecking(false);
    }
  };

  const save = async () => {
    if (busy) return;
    if (problem) {
      setTried(true);
      // More is drawn first when the field is in it.
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>(`[data-field="${problem.at}"]`)?.focus());
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await useChat.getState().saveProvider(draft(), typedKey());
      onDone();
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  };

  const removeKey = async () => {
    if (!provider) return;
    setBusy(true);
    setError(null);
    try {
      const { name, kind, baseUrl, model } = provider;
      await useChat.getState().saveProvider({ name, kind, baseUrl, model }, "");
    } catch (err) {
      setError(message(err));
    }
    setBusy(false);
  };

  const keyField = (
    <KeyField
      service={service}
      value={key}
      onChange={(typed) => {
        setKey(typed);
        setKeyFor(baseUrl);
      }}
      onLeave={() => key.trim() && leave()}
      stored={stored}
      busy={busy}
      onRemove={() => void removeKey()}
      refused={refused}
      onRetry={() => void listing.ask()}
    />
  );

  return (
    <form
      ref={form}
      aria-label={provider ? `Change ${provider.name}` : "New AI provider"}
      className="@container flex flex-col gap-3 py-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
      onKeyDown={leavesOnEscape(onDone)}
    >
      {/* Not a <label>: it would name the first choice after itself. */}
      <div className="flex flex-col gap-1.5">
        <span aria-hidden="true" className="text-13 font-medium text-muted">
          Service
        </span>
        <ServicePicker value={preset} onChange={pickService} autoFocus={!provider} />
      </div>
      {keyFirst && keyField}
      <ModelInput
        value={model}
        onChange={setModel}
        placeholder={service.group === "key" && !keyed ? "Paste the key to see the models" : "Pick one, or type its name"}
        autoFocus={Boolean(provider)}
        ready={canList}
        listing={listing}
        suggestion={listing.models && suggested(preset, listing.models)}
        errorElsewhere={refused !== null}
      />
      <More open={moreOpen} onToggle={setMore}>
        <Field label="Name" hint={provider ? "To rename a provider, add it again under the new name." : undefined}>
          {(ids) => <input {...ids} className="ui-field" data-field="name" value={name} readOnly={Boolean(provider)} onChange={(e) => setTypedName(e.target.value)} />}
        </Field>
        <Field label="Address" hint={service.group === "here" ? "Its usual place on this computer." : provider ? "A key is only sent to the address it was saved for, over https or to this computer." : undefined}>
          {(ids) => (
            <input
              {...ids}
              className="ui-field"
              data-field="address"
              value={baseUrl}
              placeholder="http://local-server:8000/v1"
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => changeUrl(e.target.value)}
              onBlur={() => {
                setLeftUrl(baseUrl.trim() !== "");
                if (baseUrl !== provider?.baseUrl) leave();
              }}
            />
          )}
        </Field>
        {preset === "custom" && (
          <div className="flex flex-col items-start gap-1">
            <span aria-hidden="true" className="text-13 font-medium text-muted">
              Kind
            </span>
            <Segmented label="Kind" value={kind} options={KINDS} onChange={setKind} />
          </div>
        )}
        {!keyFirst && keyField}
      </More>
      <p className="text-12 text-muted">{whereLine(kind, baseUrl, model, keyed)}</p>
      {(error || problem) && (
        // Always there for the button's description, in sight only once it is worth saying.
        <p id={why} role={error || tried ? "alert" : undefined} className={error ? "text-13 text-danger" : said ? "text-13 text-warning" : "sr-only"}>
          {error ?? problem?.text}
        </p>
      )}
      {checking && <p className="text-13 text-muted">Asking the model for one word…</p>}
      {check?.asked === asked && <CheckResult check={check.result} className="text-13" />}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className="ui-btn mr-auto" disabled={busy || checking || !isUrl(baseUrl) || !model.trim()} onClick={() => void test()}>
          <Words room="Testing…">{checking ? "Testing…" : "Test"}</Words>
        </button>
        <button type="button" className="ui-btn" onClick={onDone}>
          Cancel
        </button>
        {/* Not `disabled`: it can be reached, says why it waits, and pressing it leads to what is missing. */}
        <button type="submit" className="ui-btn is-primary aria-disabled:opacity-50" aria-disabled={busy || Boolean(problem)} aria-describedby={problem || error ? why : undefined}>
          <Words room={provider ? "Saving…" : "Adding…"}>{provider ? (busy ? "Saving…" : "Save") : busy ? "Adding…" : "Add"}</Words>
        </button>
      </div>
    </form>
  );
}
