// LLM provider resolver for ISyPocket.
// Prefer the configured OpenAI-compatible endpoint. The optional NVIDIA
// fixture is next. Nebius is a legacy, explicitly selected fallback.

export const NEBIUS_BASE_URL = "https://api.tokenfactory.nebius.com/v1";
export const OPENAI_DEFAULT_BASE_URL = "https://api.openai.com/v1";
export const NVIDIA_NIM_BASE_URL = "https://integrate.api.nvidia.com/v1";
export const DEFAULT_NVIDIA_MODEL = "nvidia/nemotron-3.5-lightning-30b-a3b";

export function normalizeBaseUrl(url, fallback = NEBIUS_BASE_URL) {
  const raw = String(url ?? "").trim() || fallback;
  return raw.replace(/\/+$/, "");
}

export function isLocalBaseUrl(url) {
  return /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(\/|$)/i.test(String(url ?? "").trim());
}

/**
 * Resolve active LLM provider config from environment variables.
 * Luxor is a sandbox runtime and is configured separately from model inference.
 */
export function resolveLlmProvider(env = process.env) {
  // Primary: Generic OpenAI-compatible endpoint (BYO cloud or local Ollama/vLLM/LM Studio)
  const openaiModel = (env.POCKET_OPENAI_MODEL || env.OPENAI_MODEL || "").trim();
  const openaiBase = normalizeBaseUrl(env.POCKET_OPENAI_BASE_URL || env.OPENAI_BASE_URL, OPENAI_DEFAULT_BASE_URL);
  const openaiKey = (env.POCKET_OPENAI_API_KEY || env.OPENAI_API_KEY || "").trim();
  const localNoKey = isLocalBaseUrl(openaiBase);
  if (openaiModel && (openaiKey || localNoKey)) {
    const providerName = (env.POCKET_OPENAI_PROVIDER_NAME || (localNoKey ? "openai-local" : "openai-compat")).trim();
    const effort = (env.POCKET_OPENAI_REASONING_EFFORT || "").trim();
    return {
      tier: "openai_compat",
      providerName,
      label: `OpenAI-compatible [${providerName}] (${openaiModel})`,
      apiKey: openaiKey || "local-no-key",
      model: openaiModel,
      baseUrl: openaiBase,
      extraBody: effort ? { reasoning_effort: effort } : null,
      enabled: true,
    };
  }

  // Optional development fixture: NVIDIA NIM dev fixture (backwards-compatible shorthand)
  if (env.NVIDIA_API_KEY && env.POCKET_NVIDIA_FIXTURE === "1") {
    const model = env.POCKET_NVIDIA_MODEL || DEFAULT_NVIDIA_MODEL;
    return {
      tier: "nvidia_fixture",
      providerName: "nvidia-nim-fixture",
      label: `NVIDIA NIM fixture (${model})`,
      apiKey: env.NVIDIA_API_KEY,
      model,
      baseUrl: NVIDIA_NIM_BASE_URL,
      extraBody: { chat_template_kwargs: { enable_thinking: false } },
      enabled: true,
    };
  }

  // Legacy fallback: explicit provider selection and spend approval required
  if (env.POCKET_LEGACY_PROVIDER === "nebius" && env.NEBIUS_API_KEY && env.NEBIUS_MODEL && env.NEBIUS_ALLOW_SPEND === "1") {
    return {
      tier: "nebius",
      providerName: "nebius",
      label: `Nebius (${env.NEBIUS_MODEL})`,
      apiKey: env.NEBIUS_API_KEY,
      model: env.NEBIUS_MODEL,
      baseUrl: normalizeBaseUrl(env.NEBIUS_BASE_URL, NEBIUS_BASE_URL),
      extraBody: null,
      enabled: true,
    };
  }

  // Default: Offline mock
  return {
    tier: "mock",
    providerName: "mock",
    label: "mock",
    apiKey: null,
    model: null,
    baseUrl: OPENAI_DEFAULT_BASE_URL,
    extraBody: null,
    enabled: false,
  };
}
