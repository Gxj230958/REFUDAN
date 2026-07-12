import type { CollectorSignals } from "./collector-bridge";
import type {
  PersonaPack,
  PersonaProviderDiagnostics,
  PersonalityAxes,
} from "./domain";
import { chatCompletion, deepseekBaseUrl, deepseekConfigured, deepseekModel } from "./llm-client";

interface PersonaProviderInput {
  displayName: string;
  school: string;
  major: string;
  goal: string;
  targetVision: string;
  bannedTopics: string[];
  personalityAxes: PersonalityAxes;
  signals: CollectorSignals;
  /** Optional free-text self-description the user wrote to steer generation. */
  selfDescription?: string;
}

interface PersonaProviderResult {
  persona: PersonaPack;
  diagnostics: PersonaProviderDiagnostics;
  /** An optional AI-polished Chinese self-introduction for the agent. */
  summary?: string;
}

type RemoteProviderKind = "generic" | "openai_compatible";

type ResponsesApiPayload = {
  output?: Array<{
    content?: Array<{
      type?: string;
      text?: string;
    }>;
  }>;
};

export interface PersonaProviderRuntimeSummary {
  mode: "local" | "remote";
  provider: "local" | RemoteProviderKind;
  model?: string;
  endpoint?: string;
  remoteConfigured: boolean;
  message: string;
}

function clip(value: string, limit: number) {
  return value.length <= limit ? value : `${value.slice(0, limit - 1)}...`;
}

function normalizeOpeners(openers: string[], input: PersonaProviderInput) {
  const next = openers.map((item) => item.trim()).filter(Boolean);
  if (next.length >= 2) return next.slice(0, 4);
  return [
    `围绕「${input.goal}」，你觉得接下来 6-8 周最该先验证哪一步？`,
    "你希望先看和你最接近的学长路径，还是先看一个做了不同选择的分叉路径？",
  ];
}

function localPersona(input: PersonaProviderInput): PersonaProviderResult {
  return {
    persona: {
      archetype: input.signals.personaHint.archetype || "有证据支撑的经验导航者",
      tone: input.signals.personaHint.tone || "真诚、具体、像真人学长",
      personalityAxes: input.personalityAxes,
      bannedTopics: input.bannedTopics,
      suggestedOpeners: normalizeOpeners(input.signals.personaHint.suggestedOpeners, input),
      citationStyle: "先引用脱敏证据，再用自然语言回答。",
    },
    diagnostics: {
      requested: "local",
      used: "local",
      warnings: [],
    },
    summary: input.signals.summary,
  };
}

function remoteEnabled() {
  return process.env.REFUDAN_PERSONA_PROVIDER === "remote";
}

function providerEndpoint() {
  return process.env.REFUDAN_PERSONA_API_URL?.trim() || "";
}

function providerModel() {
  return process.env.REFUDAN_PERSONA_MODEL?.trim() || "";
}

function providerApiKey() {
  return process.env.REFUDAN_PERSONA_API_KEY?.trim() || "";
}

function providerKind(): RemoteProviderKind {
  const value = process.env.REFUDAN_PERSONA_REMOTE_KIND?.trim().toLowerCase();
  if (value === "openai" || value === "openai_compatible" || value === "responses") {
    return "openai_compatible";
  }
  return "generic";
}

function providerApiVersion() {
  return process.env.REFUDAN_PERSONA_OPENAI_API_VERSION?.trim() || "";
}

function maskEndpoint(endpoint: string) {
  try {
    const url = new URL(endpoint);
    return `${url.protocol}//${url.host}${url.pathname}`;
  } catch {
    return endpoint;
  }
}

function localFallbackFromRemote(input: PersonaProviderInput, details: {
  model: string;
  endpoint?: string;
  warnings: string[];
}): PersonaProviderResult {
  const fallback = localPersona(input);
  return {
    persona: fallback.persona,
    diagnostics: {
      requested: "remote",
      used: "local",
      model: details.model,
      endpoint: details.endpoint,
      warnings: details.warnings,
    },
  };
}

function baseRemoteRequestInput(input: PersonaProviderInput) {
  return {
    displayName: input.displayName,
    school: input.school,
    major: input.major,
    goal: input.goal,
    targetVision: input.targetVision,
    bannedTopics: input.bannedTopics,
    personalityAxes: input.personalityAxes,
    summary: input.signals.summary,
    evidence: input.signals.evidence.slice(0, 8),
    topics: input.signals.topics.slice(0, 8),
    skills: input.signals.skills.slice(0, 8),
    timeline: input.signals.experienceTimeline.slice(0, 6).map((item) => ({
      title: item.title,
      stage: item.stage,
      summary: clip(item.summary, 220),
      outcomes: item.outcomes.slice(0, 4),
    })),
  };
}

function personaOutputSchema() {
  return {
    name: "refudan_persona_pack",
    schema: {
      type: "object",
      additionalProperties: false,
      properties: {
        archetype: { type: "string" },
        tone: { type: "string" },
        suggestedOpeners: {
          type: "array",
          items: { type: "string" },
        },
        citationStyle: { type: "string" },
        warnings: {
          type: "array",
          items: { type: "string" },
        },
      },
      required: ["archetype", "tone", "suggestedOpeners", "citationStyle", "warnings"],
    },
    strict: true,
  };
}

function genericRemoteRequestBody(input: PersonaProviderInput, model: string) {
  return {
    model,
    input: baseRemoteRequestInput(input),
  };
}

function openAiCompatibleRequestBody(input: PersonaProviderInput, model: string) {
  const prompt = [
    "You are building a campus-agent persona pack for REFUDAN.",
    "Return JSON only. Keep it concise, natural, and grounded in the evidence.",
    "Do not expose chain-of-thought.",
    "Produce an archetype, a tone, 2-4 suggested openers, a citation style, and optional short warnings.",
    "The agent should feel human, specific, and professionally bounded.",
  ].join(" ");

  return {
    model,
    input: [
      {
        role: "system",
        content: [
          {
            type: "input_text",
            text: prompt,
          },
        ],
      },
      {
        role: "user",
        content: [
          {
            type: "input_text",
            text: JSON.stringify(baseRemoteRequestInput(input)),
          },
        ],
      },
    ],
    text: {
      format: {
        type: "json_schema",
        ...personaOutputSchema(),
      },
    },
  };
}

function parseGenericRemotePayload(payload: unknown) {
  const record =
    payload && typeof payload === "object" && !Array.isArray(payload)
      ? (payload as Record<string, unknown>)
      : null;
  const personaRecord =
    record?.persona && typeof record.persona === "object" && !Array.isArray(record.persona)
      ? (record.persona as Record<string, unknown>)
      : null;
  const warnings =
    Array.isArray(record?.warnings) ? record.warnings.filter((item): item is string => typeof item === "string") : [];

  return {
    persona: personaRecord,
    warnings,
  };
}

function extractOutputText(payload: ResponsesApiPayload) {
  return payload.output
    ?.flatMap((item) => item.content ?? [])
    .filter((item) => item.type === "output_text" && typeof item.text === "string")
    .map((item) => item.text ?? "")
    .join("\n")
    .trim();
}

function parseOpenAiCompatiblePayload(payload: unknown) {
  const text = extractOutputText((payload ?? {}) as ResponsesApiPayload);
  if (!text) {
    return {
      persona: null as Record<string, unknown> | null,
      warnings: ["OpenAI-compatible persona provider returned no structured text output."],
    };
  }

  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    const warnings = Array.isArray(parsed.warnings)
      ? parsed.warnings.filter((item): item is string => typeof item === "string")
      : [];
    return {
      persona: parsed,
      warnings,
    };
  } catch {
    return {
      persona: null as Record<string, unknown> | null,
      warnings: ["OpenAI-compatible persona provider returned non-JSON output."],
    };
  }
}

function normalizeRemotePersonaPack(
  input: PersonaProviderInput,
  remotePersonaPack: Record<string, unknown> | null,
): PersonaProviderResult["persona"] {
  const local = localPersona(input);
  const remoteOpeners = Array.isArray(remotePersonaPack?.suggestedOpeners)
    ? remotePersonaPack.suggestedOpeners.filter((item): item is string => typeof item === "string")
    : [];

  return {
    archetype:
      typeof remotePersonaPack?.archetype === "string" && remotePersonaPack.archetype.trim()
        ? remotePersonaPack.archetype.trim()
        : local.persona.archetype,
    tone:
      typeof remotePersonaPack?.tone === "string" && remotePersonaPack.tone.trim()
        ? remotePersonaPack.tone.trim()
        : local.persona.tone,
    personalityAxes: input.personalityAxes,
    bannedTopics: input.bannedTopics,
    suggestedOpeners: normalizeOpeners(remoteOpeners.length > 0 ? remoteOpeners : local.persona.suggestedOpeners, input),
    citationStyle:
      typeof remotePersonaPack?.citationStyle === "string" && remotePersonaPack.citationStyle.trim()
        ? remotePersonaPack.citationStyle.trim()
        : local.persona.citationStyle,
  };
}

async function remotePersona(input: PersonaProviderInput): Promise<PersonaProviderResult> {
  const endpoint = providerEndpoint();
  const apiKey = providerApiKey();
  const model = providerModel() || "gpt-4.1-mini";
  const kind = providerKind();

  if (!endpoint || !apiKey) {
    return localFallbackFromRemote(input, {
      model,
      endpoint: endpoint || undefined,
      warnings: [
        "Remote persona provider is enabled, but REFUDAN_PERSONA_API_URL or REFUDAN_PERSONA_API_KEY is missing.",
      ],
    });
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
  };
  const apiVersion = providerApiVersion();
  if (apiVersion) {
    headers["OpenAI-Beta"] = apiVersion;
  }

  const response = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify(
      kind === "openai_compatible"
        ? openAiCompatibleRequestBody(input, model)
        : genericRemoteRequestBody(input, model),
    ),
  });

  if (!response.ok) {
    return localFallbackFromRemote(input, {
      model,
      endpoint,
      warnings: [`Remote persona provider returned ${response.status}. Falling back to local persona distillation.`],
    });
  }

  const payload = await response.json().catch(() => null);
  const parsed =
    kind === "openai_compatible"
      ? parseOpenAiCompatiblePayload(payload)
      : parseGenericRemotePayload(payload);

  if (!parsed.persona) {
    return localFallbackFromRemote(input, {
      model,
      endpoint,
      warnings: parsed.warnings.length > 0
        ? parsed.warnings
        : ["Remote persona provider returned no persona payload. Falling back to local persona distillation."],
    });
  }

  return {
    persona: normalizeRemotePersonaPack(input, parsed.persona),
    diagnostics: {
      requested: "remote",
      used: "remote",
      model,
      endpoint,
      warnings: parsed.warnings,
    },
  };
}

function parseJsonLoose(text: string): Record<string, unknown> | null {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/i, "")
    .trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function deepseekPersonaPrompt(input: PersonaProviderInput) {
  const payload = {
    姓名: input.displayName,
    学校: input.school,
    专业: input.major,
    当前目标: input.goal,
    中长期愿景: input.targetVision,
    性格坐标_0到100: input.personalityAxes,
    禁说主题: input.bannedTopics,
    社媒画像摘要: input.signals.summary,
    用户自述: input.selfDescription || "",
    关键证据: input.signals.evidence.slice(0, 8),
    主题标签: input.signals.topics.slice(0, 8),
    技能标签: input.signals.skills.slice(0, 8),
    经历节点: input.signals.experienceTimeline.slice(0, 6).map((item) => item.title),
  };
  const system = [
    "你是校园经验分享平台“复见”的 Agent 人格构建器。",
    "任务：根据用户的社媒公开画像与本人设定，为其生成一个自然、真实、有辨识度的中文 Agent 人格。",
    "严格只输出一个 JSON 对象，不要任何解释、前后缀或代码块围栏。",
    "JSON 字段：archetype（人格原型，6-12 字）、tone（说话语气，一句话）、suggestedOpeners（2-4 条中文开场提问）、citationStyle（引用证据的风格，一句话）、summary（80-140 字第三人称中文自我简介，突出其路径、擅长与风格，不要暴露隐私或联系方式）、warnings（可选，字符串数组）。",
    "所有文本必须是中文，贴合用户的性格坐标与真实社媒信号，尊重禁说主题，避免空泛套话与 AI 腔。",
  ].join("\n");
  return { system, user: JSON.stringify(payload) };
}

function deepseekFallback(input: PersonaProviderInput, warning: string): PersonaProviderResult {
  const local = localPersona(input);
  return {
    persona: local.persona,
    diagnostics: {
      requested: "remote",
      used: "local",
      model: deepseekModel(),
      endpoint: deepseekBaseUrl(),
      warnings: [warning],
    },
    summary: local.summary,
  };
}

async function deepseekPersona(input: PersonaProviderInput): Promise<PersonaProviderResult> {
  const local = localPersona(input);
  const { system, user } = deepseekPersonaPrompt(input);
  const result = await chatCompletion({
    system,
    messages: [{ role: "user", content: user }],
    temperature: 0.7,
    maxTokens: 700,
  });

  if (!result.ok || !result.content) {
    return deepseekFallback(input, `DeepSeek 人格生成未成功（${result.warning ?? "unknown"}），已回退到本地模板。`);
  }

  const parsed = parseJsonLoose(result.content);
  if (!parsed) {
    return deepseekFallback(input, "DeepSeek 返回的内容不是有效 JSON，已回退到本地模板。");
  }

  const openersRaw = Array.isArray(parsed.suggestedOpeners)
    ? parsed.suggestedOpeners.filter((item): item is string => typeof item === "string")
    : [];
  const warnings = Array.isArray(parsed.warnings)
    ? parsed.warnings.filter((item): item is string => typeof item === "string")
    : [];
  const summary =
    typeof parsed.summary === "string" && parsed.summary.trim() ? parsed.summary.trim() : local.summary;

  return {
    persona: {
      archetype:
        typeof parsed.archetype === "string" && parsed.archetype.trim()
          ? parsed.archetype.trim()
          : local.persona.archetype,
      tone:
        typeof parsed.tone === "string" && parsed.tone.trim() ? parsed.tone.trim() : local.persona.tone,
      personalityAxes: input.personalityAxes,
      bannedTopics: input.bannedTopics,
      suggestedOpeners: normalizeOpeners(openersRaw.length > 0 ? openersRaw : local.persona.suggestedOpeners, input),
      citationStyle:
        typeof parsed.citationStyle === "string" && parsed.citationStyle.trim()
          ? parsed.citationStyle.trim()
          : local.persona.citationStyle,
    },
    diagnostics: {
      requested: "remote",
      used: "remote",
      model: deepseekModel(),
      endpoint: deepseekBaseUrl(),
      warnings,
    },
    summary,
  };
}

export async function buildPersonaPack(input: PersonaProviderInput): Promise<PersonaProviderResult> {
  // Preferred path: the DeepSeek / OpenAI-compatible client that also powers A2A
  // chat. DEEPSEEK_BASE_URL can point at any OpenAI-compatible endpoint (a free
  // provider, a local Ollama, etc.). When no key is set we degrade gracefully.
  if (deepseekConfigured()) {
    try {
      return await deepseekPersona(input);
    } catch (error) {
      return deepseekFallback(
        input,
        error instanceof Error
          ? `DeepSeek 人格生成异常：${error.message}，已回退到本地模板。`
          : "DeepSeek 人格生成异常，已回退到本地模板。",
      );
    }
  }

  // Legacy env-based OpenAI Responses provider (optional).
  if (!remoteEnabled()) {
    return localPersona(input);
  }
  try {
    return await remotePersona(input);
  } catch (error) {
    return localFallbackFromRemote(input, {
      model: providerModel() || "gpt-4.1-mini",
      endpoint: providerEndpoint() || undefined,
      warnings: [
        error instanceof Error
          ? `Remote persona provider failed: ${error.message}. Falling back to local persona distillation.`
          : "Remote persona provider failed. Falling back to local persona distillation.",
      ],
    });
  }
}

export function personaProviderSummary(diagnostics?: PersonaProviderDiagnostics) {
  if (!diagnostics) return "本地人格生成";
  if (diagnostics.used === "remote") {
    return `AI 人格生成${diagnostics.model ? `（${diagnostics.model}）` : ""}`;
  }
  if (diagnostics.requested === "remote") {
    return "AI 调用失败，已回退本地生成";
  }
  return "本地人格生成";
}

export function getPersonaProviderRuntimeSummary(): PersonaProviderRuntimeSummary {
  if (deepseekConfigured()) {
    return {
      mode: "remote",
      provider: "openai_compatible",
      model: deepseekModel(),
      endpoint: maskEndpoint(`${deepseekBaseUrl()}/v1/chat/completions`),
      remoteConfigured: true,
      message: `Agent 人格由 DeepSeek / OpenAI 兼容 API（${deepseekModel()}）生成，结合社媒画像与你的设定；调用失败时自动回退到本地模板。`,
    };
  }

  const mode = remoteEnabled() ? "remote" : "local";
  const endpoint = providerEndpoint();
  const model = providerModel() || undefined;
  const remoteConfigured = Boolean(endpoint && providerApiKey());
  const provider = mode === "local" ? "local" : providerKind();

  if (mode === "local") {
    return {
      mode,
      provider,
      model,
      endpoint: endpoint ? maskEndpoint(endpoint) : undefined,
      remoteConfigured,
      message: "Local persona distillation is active. REFUDAN can build persona packs without an external LLM API.",
    };
  }

  const providerLabel =
    provider === "openai_compatible" ? "OpenAI-compatible Responses API" : "generic remote JSON API";

  return {
    mode,
    provider,
    model,
    endpoint: endpoint ? maskEndpoint(endpoint) : undefined,
    remoteConfigured,
    message: remoteConfigured
      ? `Remote persona distillation is enabled through ${providerLabel}. Build jobs will call the configured persona API and fall back locally if needed.`
      : `Remote persona mode is selected for ${providerLabel}, but the API endpoint or key is missing. Build jobs will fall back to local persona distillation.`,
  };
}
