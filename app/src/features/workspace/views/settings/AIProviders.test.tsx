import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// No page is opened from a test.
vi.mock("../../../../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../../lib/api")>()),
  openUrl: vi.fn(async () => {}),
}));

import { openUrl } from "../../../../lib/api";

import { useChat } from "../../../chat/store";
import { resetChat, scriptedChat, LOCAL, type Scripted } from "../../../chat/test-kit";
import { AIProviders } from "./AIProviders";

const SECRET = "sk-ant-secret-0123456789";

let chat: Scripted;

async function show() {
  render(<AIProviders />);
  return screen.findByRole("region", { name: "AI providers" });
}

const field = (form: HTMLElement, name: string) => within(form).getByLabelText(name, { selector: "input" }) as HTMLInputElement;
const keyField = (form: HTMLElement) => field(form, "Key");
const more = (form: HTMLElement) => fireEvent.click(within(form).getByRole("button", { name: "More" }));
const choose = (form: HTMLElement, name: string) => fireEvent.click(within(form).getByRole("radio", { name }));
/** What the main button waits for, as a screen reader hears it. */
const waitsFor = (form: HTMLElement, name = "Add") => {
  const button = within(form).getByRole("button", { name });
  return button.getAttribute("aria-disabled") === "true" ? document.getElementById(button.getAttribute("aria-describedby")!)!.textContent : null;
};

async function openNew(section: HTMLElement) {
  fireEvent.click(await within(section).findByRole("button", { name: "Add an AI" }));
  return within(section).getByRole("form", { name: "New AI provider" });
}

beforeEach(() => {
  localStorage.clear();
  chat = scriptedChat([{ ...LOCAL, hasKey: true }]);
  resetChat(chat);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Settings → AI providers", () => {
  it("asks before notes go to an address the vault's settings name", async () => {
    chat = scriptedChat([{ ...LOCAL, hasKey: true, confirmed: false }]);
    resetChat(chat);
    const section = await show();
    expect(await within(section).findByText(/Nothing goes to http:\/\/local-server:8000\/v1 from this computer until you confirm it/)).toBeTruthy();
    await act(async () => fireEvent.click(within(section).getByRole("button", { name: "Confirm Local server" })));
    expect(section.textContent).not.toContain("until you confirm it");
    expect(within(section).queryByRole("button", { name: "Confirm Local server" })).toBeNull();
  });

  it("adds a provider, sending its key once and never showing it", async () => {
    const section = await show();
    expect(await within(section).findByText("Local server")).toBeTruthy();
    expect(section.textContent).toContain("local-server · local-model · Key in this computer's keychain");
    // The address is behind the row's ?.
    fireEvent.click(within(section).getByRole("button", { name: "About Local server" }));
    expect(within(section).getByRole("status").textContent).toBe("Address: http://local-server:8000/v1");
    fireEvent.click(within(section).getByRole("button", { name: "About Local server" }));

    fireEvent.click(within(section).getByRole("button", { name: "Add an AI" }));
    const form = within(section).getByRole("form", { name: "New AI provider" });
    expect(within(form).queryByLabelText("Address")).toBeNull();
    more(form);
    expect(field(form, "Address").value).toBe("https://api.anthropic.com");
    fireEvent.change(field(form, "Name"), { target: { value: "local server" } });
    expect(within(form).getByText("Another provider has this name")).toBeTruthy();
    fireEvent.change(field(form, "Name"), { target: { value: "Claude" } });
    fireEvent.change(field(form, "Model"), { target: { value: "model-small" } });
    fireEvent.change(keyField(form), { target: { value: SECRET } });
    expect(keyField(form).type).toBe("password");
    await act(async () => fireEvent.submit(form));

    expect(chat.saved).toEqual([{ provider: { name: "Claude", kind: "anthropic", baseUrl: "https://api.anthropic.com", model: "model-small" }, key: SECRET }]);
    expect(within(section).queryByRole("form")).toBeNull();
    expect(section.textContent).toContain("Anthropic · model-small · Key in this computer's keychain");
    expect(document.body.innerHTML).not.toContain(SECRET);
  });

  it("keeps the stored key unless one is typed, and removes it on request", async () => {
    const section = await show();
    fireEvent.click(await within(section).findByRole("button", { name: "Change Local server" }));
    const form = within(section).getByRole("form", { name: "Change Local server" });
    expect(keyField(form).value).toBe("");
    expect(within(form).getByText(/Kept in this computer's keychain for this address\. Leave this empty to keep it\./)).toBeTruthy();
    expect(within(form).getByText(/only sent to the address it was saved for/)).toBeTruthy();
    // Another address has no key yet: the stored one stays with the address it was saved for.
    fireEvent.change(field(form, "Address"), { target: { value: "http://other-server:8000/v1" } });
    expect(within(form).getByText(/The stored key belongs to the address before/)).toBeTruthy();
    fireEvent.change(field(form, "Address"), { target: { value: "http://local-server:8000/v1" } });
    expect(field(form, "Name").readOnly).toBe(true);
    fireEvent.change(field(form, "Model"), { target: { value: "local-model" } });
    await act(async () => fireEvent.submit(form));
    // An empty key field keeps the stored key: null.
    expect(chat.saved.at(-1)).toEqual({ provider: { name: "Local server", kind: "openai", baseUrl: "http://local-server:8000/v1", model: "local-model" }, key: null });

    fireEvent.click(within(section).getByRole("button", { name: "Change Local server" }));
    const again = within(section).getByRole("form", { name: "Change Local server" });
    await act(async () => fireEvent.click(within(again).getByRole("button", { name: "Remove key" })));
    // Remove key sends "".
    expect(chat.saved.at(-1)).toEqual({ provider: { name: "Local server", kind: "openai", baseUrl: "http://local-server:8000/v1", model: "local-model" }, key: "" });
    expect(within(again).getByText("Only if the server asks for one.")).toBeTruthy();
    expect(within(again).queryByRole("button", { name: "Remove key" })).toBeNull();
  });

  it("starts from a service that fills in the kind, address and name", async () => {
    const form = await openNew(await show());
    expect((within(form).getByRole("radio", { name: "Anthropic (Claude)" }) as HTMLInputElement).checked).toBe(true);
    expect(document.activeElement).toBe(within(form).getByRole("radio", { name: "Anthropic (Claude)" }));
    more(form);
    expect(field(form, "Name").value).toBe("Anthropic");
    expect(within(form).queryByRole("radiogroup", { name: "Kind" })).toBeNull();

    // A server here wants no key: the field is out of the way, under More.
    choose(form, "Ollama");
    expect(within(form).queryByLabelText("Key")).toBeNull();
    expect(within(form).getByText("Nothing leaves this computer.")).toBeTruthy();
    more(form);
    expect(field(form, "Address").value).toBe("http://localhost:11434/v1");
    expect(field(form, "Name").value).toBe("Ollama");
    expect(keyField(form).value).toBe("");
    choose(form, "OpenRouter");
    fireEvent.change(keyField(form), { target: { value: SECRET } });
    fireEvent.change(field(form, "Model"), { target: { value: "some/model" } });
    await act(async () => fireEvent.submit(form));
    expect(chat.saved.at(-1)).toEqual({ provider: { name: "OpenRouter", kind: "openai", baseUrl: "https://openrouter.ai/api/v1", model: "some/model" }, key: SECRET });
  });

  it("keeps a name you typed, and an address you typed makes it another server", async () => {
    const form = await openNew(await show());
    choose(form, "LM Studio");
    more(form);
    fireEvent.change(field(form, "Name"), { target: { value: "Work" } });
    choose(form, "vLLM");
    more(form);
    expect(field(form, "Name").value).toBe("Work");
    expect(field(form, "Address").value).toBe("http://localhost:8000/v1");

    fireEvent.change(field(form, "Address"), { target: { value: "http://localhost:9000/v1" } });
    expect((within(form).getByRole("radio", { name: "Another server" }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(within(within(form).getByRole("radiogroup", { name: "Kind" })).getByRole("radio", { name: "Anthropic" }));
    expect(field(form, "Address").value).toBe("http://localhost:9000/v1");
    fireEvent.change(field(form, "Model"), { target: { value: "local-model" } });
    fireEvent.change(field(form, "Address"), { target: { value: "localhost:8000" } });
    // Half an address is no mistake yet; one left like that is.
    const says = within(form).getByText("The address starts with http:// or https://");
    expect(says.className).toBe("sr-only");
    fireEvent.blur(field(form, "Address"));
    expect(says.className).not.toContain("sr-only");
    expect(waitsFor(form)).toBe("The address starts with http:// or https://");
  });

  it("opens More for another server, which is named after its address", async () => {
    const form = await openNew(await show());
    choose(form, "Another server");
    expect(field(form, "Address").value).toBe("");
    expect(field(form, "Address").placeholder).toBe("http://local-server:8000/v1");
    expect(chat.drafts).toEqual([]);
    fireEvent.change(field(form, "Address"), { target: { value: "https://ai.example.org/v1" } });
    expect(field(form, "Name").value).toBe("ai.example.org");
    expect(within(form).getByText(/go to ai\.example\.org\./)).toBeTruthy();
    expect(chat.drafts).toEqual([]);
    // Its models are asked for once the address is left.
    await act(async () => fireEvent.blur(field(form, "Address")));
    expect(chat.drafts).toHaveLength(1);
    expect(within(form).getByText(/2 models listed/)).toBeTruthy();
  });

  it("says what is missing only once you try to add, and leads there", async () => {
    const section = await show();
    const form = await openNew(section);
    expect(within(form).queryByRole("alert")).toBeNull();
    expect(waitsFor(form)).toBe("Paste your key from Anthropic");
    await act(async () => fireEvent.submit(form));
    expect(within(form).getByRole("alert").textContent).toBe("Paste your key from Anthropic");
    await vi.waitFor(() => expect(document.activeElement).toBe(keyField(form)));
    expect(chat.saved).toEqual([]);
    // A problem under More opens it.
    more(form);
    fireEvent.change(field(form, "Name"), { target: { value: "" } });
    more(form);
    expect(field(form, "Name")).toBeTruthy();
  });

  it("opens the service's key page in the browser", async () => {
    const form = await openNew(await show());
    fireEvent.click(within(form).getByRole("button", { name: /^Get a key/ }));
    expect(openUrl).toHaveBeenLastCalledWith("https://console.anthropic.com/settings/keys");
    choose(form, "Ollama");
    expect(within(form).queryByRole("button", { name: /^Get a key/ })).toBeNull();
  });

  it("lists the models by itself once a pasted key has rested, and suggests one", async () => {
    chat.models = ["claude-haiku-4-5", "claude-sonnet-4-5", "claude-opus-4-1"];
    const form = await openNew(await show());
    vi.useFakeTimers();
    fireEvent.change(keyField(form), { target: { value: SECRET.slice(0, 12) } });
    await act(async () => vi.advanceTimersByTimeAsync(300));
    fireEvent.change(keyField(form), { target: { value: SECRET } });
    await act(async () => vi.advanceTimersByTimeAsync(500));
    expect(chat.drafts).toEqual([]);
    await act(async () => vi.advanceTimersByTimeAsync(200));
    expect(chat.drafts.map((d) => d.key)).toEqual([SECRET]);
    expect(field(form, "Model").value).toBe("");
    fireEvent.click(within(form).getByRole("button", { name: "Use claude-sonnet-4-5" }));
    expect(field(form, "Model").value).toBe("claude-sonnet-4-5");
    expect(waitsFor(form)).toBeNull();
    // Leaving the field does not ask the same again.
    fireEvent.blur(keyField(form));
    await act(async () => vi.advanceTimersByTimeAsync(2000));
    expect(chat.drafts).toHaveLength(1);
  });

  it("asks a server on this computer by itself, and not one the arrows pass by", async () => {
    const form = await openNew(await show());
    vi.useFakeTimers();
    choose(form, "Ollama");
    await act(async () => vi.advanceTimersByTimeAsync(100));
    choose(form, "LM Studio");
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(chat.drafts.map((d) => d.provider.baseUrl)).toEqual(["http://localhost:1234/v1"]);
  });

  it("never sends a key to a service it was not typed for", async () => {
    const form = await openNew(await show());
    vi.useFakeTimers();
    fireEvent.change(keyField(form), { target: { value: SECRET } });
    choose(form, "OpenAI (ChatGPT models)");
    expect(keyField(form).value).toBe("");
    await act(async () => vi.advanceTimersByTimeAsync(2000));
    expect(chat.drafts).toEqual([]);
    // Back at the first, the key is still there.
    choose(form, "Anthropic (Claude)");
    expect(keyField(form).value).toBe(SECRET);
    // Nor to another address by itself.
    more(form);
    fireEvent.change(field(form, "Address"), { target: { value: "https://ai.example.org/v1" } });
    fireEvent.blur(field(form, "Address"));
    await act(async () => vi.advanceTimersByTimeAsync(2000));
    expect(chat.drafts).toEqual([]);
  });

  it("says a refused key beside the key, with a way to try again", async () => {
    const form = await openNew(await show());
    chat.failNext("Anthropic does not accept this key.");
    fireEvent.change(keyField(form), { target: { value: SECRET } });
    await act(async () => fireEvent.blur(keyField(form)));
    expect(within(form).getAllByRole("alert").map((a) => a.textContent)).toEqual(["Anthropic does not accept this key."]);
    expect(keyField(form).getAttribute("aria-invalid")).toBe("true");
    await act(async () => fireEvent.click(within(form).getByRole("button", { name: "Try again" })));
    expect(within(form).queryByRole("alert")).toBeNull();
    expect(within(form).getByText(/2 models listed/)).toBeTruthy();
  });

  it("shows the service a provider was set up from when changing it", async () => {
    chat = scriptedChat([{ ...LOCAL, name: "Ollama", baseUrl: "http://localhost:11434/v1/" }]);
    resetChat(chat);
    const section = await show();
    fireEvent.click(await within(section).findByRole("button", { name: "Change Ollama" }));
    const form = within(section).getByRole("form", { name: "Change Ollama" });
    expect((within(form).getByRole("radio", { name: "Ollama" }) as HTMLInputElement).checked).toBe(true);
    expect(document.activeElement).toBe(field(form, "Model"));
  });

  it("lists the provider's models to pick from, keeping free text", async () => {
    chat.models = ["model-large", "model-small", "other-model"];
    const section = await show();
    fireEvent.click(await within(section).findByRole("button", { name: "Add an AI" }));
    const form = within(section).getByRole("form", { name: "New AI provider" });
    fireEvent.change(keyField(form), { target: { value: SECRET } });
    await act(async () => fireEvent.click(within(form).getByRole("button", { name: "List models" })));
    // The typed key goes with this request only.
    expect(chat.drafts.at(-1)).toEqual({ provider: { name: "Anthropic", kind: "anthropic", baseUrl: "https://api.anthropic.com", model: "" }, key: SECRET });
    const list = within(form).getByRole("listbox", { name: "Models" });
    expect(within(list).getAllByRole("option").map((o) => o.textContent)).toEqual(["model-large", "model-small", "other-model"]);
    expect(within(form).getByText("3 models listed: pick one, or type a name.")).toBeTruthy();

    fireEvent.change(field(form, "Model"), { target: { value: "SMALL" } });
    expect(within(form).getAllByRole("option").map((o) => o.textContent)).toEqual(["model-small"]);
    fireEvent.click(within(form).getByRole("option", { name: "model-small" }));
    expect(field(form, "Model").value).toBe("model-small");
    expect(within(form).queryByRole("listbox")).toBeNull();

    // The arrows open the list and Enter picks; Escape closes only the list.
    fireEvent.change(field(form, "Model"), { target: { value: "" } });
    fireEvent.keyDown(field(form, "Model"), { key: "Escape" });
    expect(within(section).getByRole("form")).toBeTruthy();
    expect(within(form).queryByRole("listbox")).toBeNull();
    fireEvent.keyDown(field(form, "Model"), { key: "ArrowDown" });
    within(form).getAllByRole("option")[2]!.focus();
    fireEvent.keyDown(within(form).getByRole("listbox"), { key: "Enter" });
    expect(field(form, "Model").value).toBe("other-model");
    expect(document.body.textContent).not.toContain(SECRET);

    // Another address asks again.
    fireEvent.click(within(form).getByRole("radio", { name: "OpenAI (ChatGPT models)" }));
    expect(within(form).queryByRole("button", { name: "Show models" })).toBeNull();
    expect(within(form).queryByText(/models listed/)).toBeNull();
  });

  it("says why the models could not be listed, leaving the name to type", async () => {
    const section = await show();
    fireEvent.click(await within(section).findByRole("button", { name: "Add an AI" }));
    const form = within(section).getByRole("form", { name: "New AI provider" });
    fireEvent.click(within(form).getByRole("radio", { name: "Ollama" }));
    chat.failNext("Could not reach Ollama at http://localhost:11434/v1/models. Is Ollama or LM Studio running? Start it, then try again.");
    await act(async () => fireEvent.click(within(form).getByRole("button", { name: "List models" })));
    expect(within(form).getByRole("alert").textContent).toContain("Is Ollama or LM Studio running?");
    expect(within(form).queryByRole("listbox")).toBeNull();
    fireEvent.change(field(form, "Model"), { target: { value: "local-model" } });
    expect(field(form, "Model").value).toBe("local-model");
  });

  it("tests the connection before saving, with the key typed", async () => {
    const section = await show();
    fireEvent.click(await within(section).findByRole("button", { name: "Add an AI" }));
    const form = within(section).getByRole("form", { name: "New AI provider" });
    const test = within(form).getByRole("button", { name: "Test" }) as HTMLButtonElement;
    expect(test.disabled).toBe(true);
    fireEvent.change(field(form, "Model"), { target: { value: "model-small" } });
    fireEvent.change(keyField(form), { target: { value: SECRET } });
    await act(async () => fireEvent.click(test));
    expect(chat.drafts.at(-1)).toEqual({ provider: { name: "Anthropic", kind: "anthropic", baseUrl: "https://api.anthropic.com", model: "model-small" }, key: SECRET });
    expect(within(form).getByText(/answered in/).closest('[role="status"]')!.textContent).toBe("Anthropic answered in 1.2 s · “OK”");
    // Nothing is saved until you add it.
    expect(chat.saved).toEqual([]);
    // A result is for what was tested: another model clears it.
    fireEvent.change(field(form, "Model"), { target: { value: "model-large" } });
    expect(within(form).queryByText(/answered in/)).toBeNull();

    chat.failNext("Anthropic answered 401: invalid x-api-key. Check the API key in Settings.");
    await act(async () => fireEvent.click(test));
    expect(within(form).getByText(/Check the API key/)).toBeTruthy();
    // The key stays in its own field, and nowhere else on the page.
    expect(document.body.textContent).not.toContain(SECRET);
  });

  it("removes a provider after asking", async () => {
    const section = await show();
    fireEvent.click(await within(section).findByRole("button", { name: "Remove Local server" }));
    const ask = within(section).getByRole("alertdialog", { name: "Remove Local server?" });
    expect(document.activeElement).toBe(within(ask).getByRole("button", { name: "Cancel" }));
    fireEvent.click(within(ask).getByRole("button", { name: "Cancel" }));
    expect(within(section).getByText("Local server")).toBeTruthy();
    fireEvent.click(within(section).getByRole("button", { name: "Remove Local server" }));
    await act(async () => fireEvent.click(within(section).getByRole("button", { name: "Remove" })));
    expect(within(section).queryByText("Local server")).toBeNull();
    expect(within(section).getByText("No AI is set up yet")).toBeTruthy();
  });

  it("gives the keyboard back to the button a form or a question was opened from", async () => {
    const section = await show();
    const opened = async (name: string) => {
      const button = await within(section).findByRole("button", { name });
      button.focus();
      fireEvent.click(button);
    };
    for (const [name, role] of [["Change Local server", "form"], ["Remove Local server", "alertdialog"], ["Add an AI", "form"]] as const) {
      await opened(name);
      fireEvent.keyDown(within(section).getByRole(role), { key: "Escape" });
      expect(document.activeElement, name).toBe(within(section).getByRole("button", { name }));
    }
    // Its row is gone with it: what is next is to add another.
    await opened("Remove Local server");
    await act(async () => fireEvent.click(within(section).getByRole("button", { name: "Remove" })));
    expect(document.activeElement).toBe(within(section).getByRole("button", { name: "Add an AI" }));
  });

  it("does not ask to remove a provider added again under the name of a removed one", async () => {
    const section = await show();
    fireEvent.click(await within(section).findByRole("button", { name: "Remove Local server" }));
    await act(async () => fireEvent.click(within(section).getByRole("button", { name: "Remove" })));
    await act(async () => useChat.getState().saveProvider({ name: LOCAL.name, kind: "openai", baseUrl: LOCAL.baseUrl, model: LOCAL.model }, null));
    expect(within(section).queryByRole("alertdialog")).toBeNull();
    expect(within(section).getByRole("button", { name: "Change Local server" })).toBeTruthy();
  });

  it("tests a provider's connection and says how it went", async () => {
    const section = await show();
    await within(section).findByText("Local server");
    await act(async () => fireEvent.click(within(section).getByRole("button", { name: "Test Local server" })));
    expect((await within(section).findByRole("status")).textContent).toBe("Local server answered in 1.2 s · “OK”");
    chat.failNext("Local server answered 404: model not found. Check the base URL and the model's name.");
    await act(async () => fireEvent.click(within(section).getByRole("button", { name: "Test Local server" })));
    expect((await within(section).findByRole("status")).textContent).toContain("Check the base URL and the model's name.");
  });

  it("keeps what the server really said folded under a failed test", async () => {
    const section = await show();
    await within(section).findByText("Local server");
    chat.testProvider = async () => ({ ok: false, model: "local-model", millis: 5, reply: "", message: "The server has no such model.", detail: "404 model_not_found" });
    await act(async () => fireEvent.click(within(section).getByRole("button", { name: "Test Local server" })));
    expect(within(section).getByRole("status").textContent).toBe("The server has no such model.");
    expect(section.textContent).not.toContain("model_not_found");
    fireEvent.click(within(section).getByRole("button", { name: "Details" }));
    expect(within(section).getByText("404 model_not_found")).toBeTruthy();
    expect(within(section).getByRole("button", { name: "Copy" })).toBeTruthy();
  });

  it("offers a server that runs on this computer when nothing is set up", async () => {
    chat = scriptedChat([]);
    chat.here = [
      { id: "ollama", label: "Ollama", use: "provider", baseUrl: "http://localhost:11434/v1", models: ["llama3", "qwen3", "gemma3"] },
      { id: "claude-code", label: "Claude Code", use: "agent", provider: "Claude Code" },
    ];
    const asked = vi.spyOn(chat, "foundHere");
    resetChat(chat);
    const section = await show();
    expect(await within(section).findByText("No AI is set up yet")).toBeTruthy();
    const use = await within(section).findByRole("button", { name: "Use Ollama" });
    // Agents are set up in their own group.
    expect(within(section).queryByRole("button", { name: "Use Claude Code" })).toBeNull();
    // Opening the form and leaving it does not look again.
    const form = await openNew(section);
    fireEvent.click(within(form).getByRole("button", { name: "Cancel" }));
    expect(asked).toHaveBeenCalledTimes(1);
    expect(use.isConnected).toBe(false);
    await act(async () => fireEvent.click(within(section).getByRole("button", { name: "Use Ollama" })));
    expect(chat.saved).toEqual([{ provider: { name: "Ollama", kind: "openai", baseUrl: "http://localhost:11434/v1", model: "llama3" }, key: null }]);
    expect(section.textContent).toContain("On this computer · llama3 · No key needed");
    expect(within(section).queryByText("No AI is set up yet")).toBeNull();
  });

  it("does not look for servers while something is set up", async () => {
    const asked = vi.spyOn(chat, "foundHere");
    const section = await show();
    await within(section).findByText("Local server");
    expect(asked).not.toHaveBeenCalled();
  });
});
