import { describe, expect, it } from "vitest";

import { canChat, offered, suggested } from "./models";

describe("the models offered for chats", () => {
  it("leaves out those that do something else", () => {
    const others = ["text-embedding-3-small", "text-embedding-nomic-embed-text-v1.5", "whisper-1", "tts-1-hd", "gpt-4o-mini-tts", "dall-e-3", "gpt-image-1", "omni-moderation-latest", "gpt-realtime", "gpt-4o-transcribe", "babbage-002"];
    expect(others.filter(canChat)).toEqual([]);
    const chats = ["gpt-5", "gpt-4o-mini", "o3", "claude-opus-4-5", "qwen3:8b", "meta-llama/llama-3.3-70b-instruct", "imagined-7b"];
    expect(chats.filter(canChat)).toEqual(chats);
    expect(offered(["whisper-1", "gpt-5"])).toEqual(["gpt-5"]);
    // A server with only such names still offers them.
    expect(offered(["my-image-reader"])).toEqual(["my-image-reader"]);
  });

  it("suggests a good first one", () => {
    expect(suggested("anthropic", ["claude-haiku-4-5-20251001", "claude-3-5-sonnet-20241022", "claude-sonnet-4-5-20250929", "claude-opus-4-1-20250805"])).toBe("claude-sonnet-4-5-20250929");
    expect(suggested("anthropic", ["claude-sonnet-4-20250514", "claude-opus-4-20250514"])).toBe("claude-opus-4-20250514");
    expect(suggested("openai", ["gpt-4-0613", "gpt-5-mini", "gpt-5", "gpt-4.1", "o3"])).toBe("gpt-5");
    expect(suggested("ollama", ["llama3", "qwen3"])).toBe("llama3");
    expect(suggested("ollama", [])).toBeNull();
  });
});
