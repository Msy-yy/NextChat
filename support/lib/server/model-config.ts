import { providerOf, providers } from "../providers";
import type { ModelRole, ModelSetting } from "../types";
import { reveal, seal, SupportError } from "./security";

export function approvedHosts() {
  return (process.env.MODEL_ALLOWED_HOSTS || "")
    .toLowerCase()
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function allowedTarget(value: string) {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      approvedHosts().includes(url.host.toLowerCase())
    );
  } catch {
    return false;
  }
}

export function active(setting: ModelSetting) {
  return setting.enabled && !!setting.key && !!setting.model && allowedTarget(setting.url);
}

// Tests and saves use identical credential boundaries, even when sent without the UI.
export function prepareSetting(
  role: ModelRole,
  previous: ModelSetting,
  incoming: ModelSetting,
): ModelSetting {
  const { model, url, key, enabled, configured } = incoming;
  const provider = providerOf(incoming);
  const retained =
    previous.url === url && providerOf(previous) === provider && configured !== false
      ? previous.key
      : undefined;
  if (key && /[\r\n]/.test(key)) throw new SupportError("Enter a single-line API key.");
  const stored = key ? seal(key, role + ":" + url) : retained;
  if (enabled) {
    if (!url || !model || !stored)
      throw new SupportError("Enter an endpoint, model and key before enabling " + role + ".");
    if (!allowedTarget(url))
      throw new SupportError("The " + role + " endpoint must be approved in MODEL_ALLOWED_HOSTS.");
    if (!Object.hasOwn(providers[provider].models, role))
      throw new SupportError("Choose a provider that supports " + role + ".");
    if (provider === "openai" && url.replace(/\/+$/, "") !== providers.openai.url)
      throw new SupportError(
        "Use the OpenAI base URL https://api.openai.com/v1 or choose Custom for a compatible gateway.",
      );
    if (/\/(chat\/completions|responses|embeddings|rerank)\/*$/i.test(url))
      throw new SupportError("Use the API base URL without the operation path.");
  }
  return { provider, model, url, enabled, key: stored };
}

export function unlockSetting(role: ModelRole, item: ModelSetting): ModelSetting {
  const enabled = active(item);
  return {
    provider: providerOf(item),
    model: item.model,
    url: item.url,
    enabled,
    configured: enabled,
    key: enabled ? reveal(item.key!, role + ":" + item.url) : undefined,
  };
}
