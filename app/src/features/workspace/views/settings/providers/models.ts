// Which of the models a service lists are offered for chats, and which one a
// new provider is best started with.

import type { PresetId } from "./presets";

/** Parts of the names of models that do something else than chat: search indexes, speech, pictures, checks. */
const NOT_CHAT = /(^|[-_/:.])(embed|embedding|embeddings|whisper|tts|dall-e|image|moderation|realtime|transcribe|sora|babbage|davinci)([-_/:.]|\d|$)/i;

export const canChat = (model: string): boolean => !NOT_CHAT.test(model);

/** The models to offer. When none looks like a chat model, all of them: a name can mislead. */
export function offered(models: readonly string[]): string[] {
  const chat = models.filter(canChat);
  return chat.length > 0 ? chat : [...models];
}

/** The version in a model's name, as numbers: "claude-opus-4-1-20250805" is [4, 1]. Dates are no versions. */
const version = (model: string): number[] => (model.match(/\d+/g) ?? []).filter((n) => n.length <= 2).map(Number);

function newer(a: string, b: string): number {
  const [x, y] = [version(a), version(b)];
  return (y[0] ?? 0) - (x[0] ?? 0) || (y[1] ?? 0) - (x[1] ?? 0);
}

/** A good model to start with: Anthropic's newest Opus or Sonnet, OpenAI's newest GPT in its plain form, else the first listed. */
export function suggested(service: PresetId, models: readonly string[]): string | null {
  const known =
    service === "anthropic"
      ? models.filter((m) => /^claude-.*(opus|sonnet)/.test(m)).sort((a, b) => newer(a, b) || Number(b.includes("opus")) - Number(a.includes("opus")))
      : service === "openai"
        ? models.filter((m) => /^gpt-\d/.test(m)).sort((a, b) => newer(a, b) || a.length - b.length)
        : [];
  return known[0] ?? models[0] ?? null;
}
