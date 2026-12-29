// Signing in with ChatGPT happens in the browser and can take minutes, so it
// is followed here and not in the row that started it: Settings can close
// meanwhile, and how it ended is then said in a toast.

import { create } from "zustand";

import { CHATGPT_NAME, chatgptProblem, chatgptSignInCancel, chatgptSignInStart, onChatGptSignIn, type ChatGptSignInEnd } from "../../../chat/chatgpt";
import { useChat } from "../../../chat/store";
import { useWorkspace } from "../../store";
import { freeName } from "./providers/presets";

/** The model a ChatGPT provider starts with when the account lists none. */
const DEFAULT_MODEL = "gpt-6.1-sol";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

type Phase = { is: "idle" } | { is: "waiting"; url: string } | { is: "problem"; text: string; retry: boolean };

const IDLE: Phase = { is: "idle" };

/** How far the sign-in is. A new object each time it changes, also from idle to idle. */
export const useChatGptPhase = create<{ phase: Phase }>(() => ({ phase: IDLE }));
const show = (phase: Phase) => useChatGptPhase.setState({ phase });

/** Makes the ChatGPT provider in this vault's settings, if it has none: the
 * account's first model, else a documented name. */
export async function addChatGptProvider(): Promise<void> {
  const chat = useChat.getState();
  if (chat.providers === null) await chat.loadProviders();
  const known = useChat.getState().providers ?? [];
  if (known.some((p) => p.kind === "chatgpt")) return;
  const draft = { name: freeName(CHATGPT_NAME, known.map((p) => p.name)), kind: "chatgpt" as const, baseUrl: "", model: "" };
  const models = await chat.ensure().listProviderModels(draft, null).catch(() => [] as string[]);
  await useChat.getState().saveProvider({ ...draft, model: models[0] ?? DEFAULT_MODEL }, null);
}

let stop: (() => void) | null = null;
/** How many rows show the sign-in now. */
let rows = 0;

/** Stops listening once nobody looks and nothing is under way. */
function release(): void {
  if (rows > 0 || useChatGptPhase.getState().phase.is === "waiting") return;
  stop?.();
  stop = null;
  show(IDLE);
}

function ended(end: ChatGptSignInEnd): void {
  const { toast } = useWorkspace.getState();
  const problem = chatgptProblem(end);
  show(problem ? { is: "problem", text: problem, retry: end.state !== "denied" } : { is: "idle" });
  if (problem && rows === 0) toast(problem, "failed");
  if (end.state === "signed") {
    toast(`Signed in with ChatGPT${end.email ? ` as ${end.email}` : ""}. You're using your ChatGPT plan; manage usage in ChatGPT → Settings → Usage.`);
    void addChatGptProvider().catch((err) => toast(message(err), "failed"));
  }
  release();
}

/** A row shows the sign-in: hears how it ends. Returns how to stop, which waits for a sign-in under way. */
export function followChatGptSignIn(): () => void {
  rows += 1;
  stop ??= onChatGptSignIn(ended);
  return () => {
    rows -= 1;
    release();
  };
}

export async function startChatGptSignIn(fixedPort = false): Promise<void> {
  try {
    show({ is: "waiting", url: (await chatgptSignInStart(fixedPort)).url });
  } catch (err) {
    show({ is: "problem", text: message(err), retry: false });
  }
}

export function cancelChatGptSignIn(): void {
  show({ is: "idle" });
  void chatgptSignInCancel();
}
