// Single source of truth for environment configuration.
//
// SECURITY MODEL:
// - Every secret / API credential lives ONLY in the `.env` file, which is
//   gitignored. Nothing in this file (or anywhere in the source tree) hardcodes
//   a key, password, or token — this module only READS `process.env` and applies
//   safe, non-secret defaults (e.g. a public base URL).
// - These are all SERVER-SIDE variables (no `NEXT_PUBLIC_` prefix), so Next.js
//   never ships them to the browser. Do NOT rename any of these with a
//   `NEXT_PUBLIC_` prefix unless the value is truly public.
// - Import from this module instead of reaching into `process.env` directly, so
//   there is one documented place that defines every configuration key.

function readString(name: string, fallback = ""): string {
  return process.env[name]?.trim() || fallback;
}

function readBool(name: string, fallback: boolean): boolean {
  const value = process.env[name]?.trim().toLowerCase();
  if (value === undefined || value === "") return fallback;
  return value === "true" || value === "1" || value === "yes";
}

// --- AI / LLM ---------------------------------------------------------------
// Drives both A2A agent-to-agent chat and the agent persona/summary generation.
// The client is OpenAI-compatible, so `baseUrl` can point at DeepSeek, a local
// Ollama server, Groq's free tier, or any other `/v1/chat/completions` endpoint.
export const aiEnv = {
  apiKey: () => readString("DEEPSEEK_API_KEY"),
  /** Base URL WITHOUT a trailing `/v1` — the client appends `/v1/chat/completions`. */
  baseUrl: () =>
    readString("DEEPSEEK_BASE_URL", "https://api.deepseek.com")
      .replace(/\/+$/, "")
      .replace(/\/v1$/i, ""),
  model: () => readString("DEEPSEEK_MODEL", "deepseek-chat"),
  configured: () => Boolean(readString("DEEPSEEK_API_KEY")),
};

// --- Database ---------------------------------------------------------------
export const dbEnv = {
  /** Full connection string, e.g. mysql://user:password@host:port/dbname. */
  url: () => readString("DATABASE_URL"),
  configured: () => Boolean(readString("DATABASE_URL")),
};

// --- Collector / social scraping service ------------------------------------
export const collectorEnv = {
  pythonBin: () => readString("REFUDAN_PYTHON_BIN", "python"),
  legacyPipelineDir: () => readString("REFUDAN_LEGACY_XHS_PIPELINE_DIR"),
  githubToken: () => readString("REFUDAN_GITHUB_TOKEN"),
  usePythonCollector: () => readBool("REFUDAN_USE_PYTHON_COLLECTOR", true),
  useLegacyPipeline: () => readBool("REFUDAN_USE_LEGACY_PIPELINE", true),
};

// --- Legacy env-based OpenAI persona provider (optional) --------------------
// Only used when DEEPSEEK_* is not set and REFUDAN_PERSONA_PROVIDER=remote.
export const legacyPersonaEnv = {
  provider: () => readString("REFUDAN_PERSONA_PROVIDER", "local"),
  apiUrl: () => readString("REFUDAN_PERSONA_API_URL"),
  apiKey: () => readString("REFUDAN_PERSONA_API_KEY"),
  model: () => readString("REFUDAN_PERSONA_MODEL"),
  remoteKind: () => readString("REFUDAN_PERSONA_REMOTE_KIND"),
  openAiApiVersion: () => readString("REFUDAN_PERSONA_OPENAI_API_VERSION"),
};
