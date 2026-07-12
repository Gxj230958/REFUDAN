// DeepSeek (OpenAI-compatible) chat client for driving A2A agent replies.
//
// Design goals:
// - Zero hard dependency: if no API key is configured, every call returns null
//   so the caller can fall back to the deterministic template dialogue. The app
//   stays fully usable offline / without a key.
// - Never throw into the request path: network / provider errors resolve to null
//   and are surfaced as a graceful fallback, never a 500.
// - All configuration comes from lib/env.ts (the single .env-backed source).

import { aiEnv } from "./env";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ChatCompletionInput {
  system?: string;
  messages: ChatMessage[];
  temperature?: number;
  maxTokens?: number;
  /** Abort the request if the provider takes longer than this (ms). */
  timeoutMs?: number;
}

export interface ChatCompletionResult {
  ok: boolean;
  content: string | null;
  /** Non-fatal diagnostic, useful for logging / debug panels. */
  warning?: string;
}

export function deepseekApiKey() {
  return aiEnv.apiKey();
}

export function deepseekModel() {
  return aiEnv.model();
}

/**
 * Base URL WITHOUT the `/v1` suffix. `/v1/chat/completions` is appended here, so
 * a value that already ends in `/v1` would double it and 404 — env.ts normalizes it.
 */
export function deepseekBaseUrl() {
  return aiEnv.baseUrl();
}

export function deepseekConfigured() {
  return aiEnv.configured();
}

export function llmRuntimeSummary() {
  const configured = deepseekConfigured();
  return {
    configured,
    model: deepseekModel(),
    baseUrl: deepseekBaseUrl(),
    message: configured
      ? `DeepSeek 已配置，A2A 对话将由 ${deepseekModel()} 生成，失败时回退到内置模板。`
      : "未配置 DEEPSEEK_API_KEY，A2A 对话使用内置中文模板。填入 key 后自动切换为 LLM 生成。",
  };
}

export async function chatCompletion(input: ChatCompletionInput): Promise<ChatCompletionResult> {
  const apiKey = deepseekApiKey();
  if (!apiKey) {
    return { ok: false, content: null, warning: "deepseek_not_configured" };
  }

  const endpoint = `${deepseekBaseUrl()}/v1/chat/completions`;
  const messages: ChatMessage[] = input.system
    ? [{ role: "system", content: input.system }, ...input.messages]
    : input.messages;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), input.timeoutMs ?? 20_000);

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: deepseekModel(),
        messages,
        temperature: input.temperature ?? 0.8,
        max_tokens: input.maxTokens ?? 512,
        stream: false,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        ok: false,
        content: null,
        warning: `deepseek_http_${response.status}`,
      };
    }

    const payload = (await response.json().catch(() => null)) as
      | { choices?: Array<{ message?: { content?: string } }> }
      | null;
    const content = payload?.choices?.[0]?.message?.content?.trim() || "";
    if (!content) {
      return { ok: false, content: null, warning: "deepseek_empty_output" };
    }
    return { ok: true, content };
  } catch (error) {
    return {
      ok: false,
      content: null,
      warning:
        error instanceof Error && error.name === "AbortError"
          ? "deepseek_timeout"
          : `deepseek_error:${error instanceof Error ? error.message : "unknown"}`,
    };
  } finally {
    clearTimeout(timeout);
  }
}
