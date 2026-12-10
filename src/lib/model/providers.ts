import type { ModelConfiguration } from "@/lib/model/config";
import type { ModelMessage } from "@/lib/shared/model";

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null;
}

async function readResponse(response: Response): Promise<unknown> {
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const providerMessage = isRecord(body) && isRecord(body.error) && typeof body.error.message === "string"
      ? body.error.message
      : "The configured model provider returned an error.";
    throw new Error(providerMessage);
  }
  return body;
}

function readOpenAiContent(body: unknown): string {
  if (!isRecord(body) || !Array.isArray(body.choices)) throw new Error("The model provider returned an invalid response.");
  const choice = body.choices[0];
  if (!isRecord(choice) || !isRecord(choice.message) || typeof choice.message.content !== "string") {
    throw new Error("The model provider returned no text response.");
  }
  return choice.message.content;
}

function readAnthropicContent(body: unknown): string {
  if (!isRecord(body) || !Array.isArray(body.content)) throw new Error("The model provider returned an invalid response.");
  const textBlock = body.content.find((part) => isRecord(part) && part.type === "text" && typeof part.text === "string");
  if (!isRecord(textBlock) || typeof textBlock.text !== "string") throw new Error("The model provider returned no text response.");
  return textBlock.text;
}

export async function callModel(configuration: ModelConfiguration, messages: ModelMessage[], maxTokens = 512): Promise<string> {
  const { provider, model, apiKey } = configuration;
  if (provider === "anthropic") {
    const system = messages.filter((message) => message.role === "system").map((message) => message.content).join("\n\n");
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01"
      },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        system,
        messages: messages.filter((message) => message.role !== "system").map(({ role, content }) => ({ role, content }))
      }),
      signal: AbortSignal.timeout(30_000)
    });
    return readAnthropicContent(await readResponse(response));
  }

  const endpoint = provider === "openai"
    ? "https://api.openai.com/v1/chat/completions"
    : "https://api.perplexity.ai/chat/completions";
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ model, messages, max_tokens: maxTokens }),
    signal: AbortSignal.timeout(30_000)
  });
  return readOpenAiContent(await readResponse(response));
}
