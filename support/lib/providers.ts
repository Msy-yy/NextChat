import type { ModelRole, ModelSetting, ProviderId } from "./types";

type Provider = { name: string; url: string; models: Partial<Record<ModelRole, string>> };
export const providers: Record<ProviderId, Provider> = {
  openai: {
    name: "OpenAI",
    url: "https://api.openai.com/v1",
    models: { chat: "gpt-6-luna", vision: "gpt-6-luna", embedding: "text-embedding-3-small" },
  },
  qwen: {
    name: "Qwen",
    url: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
    models: { chat: "qwen3-vl-plus", vision: "qwen3-vl-plus", embedding: "text-embedding-v4" },
  },
  deepseek: {
    name: "DeepSeek",
    url: "https://api.deepseek.com/v1",
    models: { chat: "deepseek-flash" },
  },
  custom: { name: "Custom", url: "", models: { chat: "", vision: "", embedding: "", rerank: "" } },
};

export function providerOf(item: ModelSetting): ProviderId {
  if (item.provider) return item.provider;
  const base = item.url.replace(/\/+$/, "");
  if (base === providers.openai.url) return "openai";
  if (base === providers.qwen.url) return "qwen";
  if (base === providers.deepseek.url) return "deepseek";
  return "custom";
}
