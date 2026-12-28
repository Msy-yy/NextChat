import { products, entries } from "../seed";
import type { AdminState, Entry, Guide, ModelRole, ModelSetting, Settings } from "../types";
import { mutate, read, storage } from "./persistence";
import { reveal, seal, SupportError } from "./security";

export type Workspace = AdminState & {
  live: Record<string, number>;
  seen: Record<string, number>;
  revoked: Record<string, number>;
};

const roles = ["chat", "vision", "embedding", "rerank"] as const;
function mapSettings(map: (role: ModelRole) => ModelSetting): Settings {
  return Object.fromEntries(roles.map((role) => [role, map(role)])) as Settings;
}

export const isLive = process.env.SUPPORT_MODE === "live";
const samples = new Set(entries.map((entry) => entry.id));

function initial(): Workspace {
  const initialEntries = isLive ? [] : entries;
  return {
    products: structuredClone(products),
    entries: structuredClone(initialEntries),
    live: Object.fromEntries(
      initialEntries
        .filter((e) => e.status === "published" && e.visibility === "public")
        .map((e) => [e.id, e.version]),
    ),
    settings: mapSettings(() => ({ url: "", model: "", enabled: false })),
    contacts: { email: "", whatsapp: "", wechat: "", ticket: "" },
    history: [],
    issues: [],
    seen: {},
    revoked: {},
    audit: [],
    storage,
  };
}

function expire(state: Workspace) {
  const now = Date.now();
  for (const map of [state.seen, state.revoked]) {
    for (const [id, expires] of Object.entries(map)) if (expires <= now) delete map[id];
  }
  state.issues = state.issues.filter((i) => now - Date.parse(i.updatedAt) < 90 * 86400_000);
  state.audit = state.audit.filter((a) => now - Date.parse(a.at) < 180 * 86400_000);
  return state;
}

export async function loadWorkspace() {
  return expire(await read(initial));
}
export function updateWorkspace<R>(change: (state: Workspace) => R) {
  return mutate(initial, (state) => change(expire(state)));
}

export function adminView(state: Workspace): AdminState {
  const { entries, history, issues, live, products, contacts, settings, audit } = state;
  return {
    entries,
    history,
    issues,
    live,
    products,
    contacts,
    storage,
    audit,
    settings: mapSettings((role) => {
      const { key, ...visible } = settings[role];
      return { ...visible, configured: !!key };
    }),
  };
}

// Gallery and chat must only ever see an explicit projection of an active
// published revision. Never spread an Entry into any customer-facing object.
function project(entry: Entry, allowed: string[]): Guide {
  const { id, title, version, summary, warning, mode, updatedAt, steps, codes, keywords } = entry;
  return {
    id,
    title,
    version,
    summary,
    warning,
    mode,
    updatedAt,
    steps,
    codes,
    keywords,
    products: allowed,
  };
}

export function released(state: Workspace) {
  const products = state.products.filter((p) => p.active);
  const active = new Set(products.map((p) => p.id));
  const guides: Guide[] = [];
  for (const draft of state.entries) {
    if (isLive && (samples.has(draft.id) || draft.sourceName === "sample-sops.txt")) continue;
    if (draft.visibility !== "public" || draft.status === "withdrawn") continue;
    const revision = state.live[draft.id];
    if (!revision) continue;
    const item =
      draft.version === revision
        ? draft
        : state.history.find((h) => h.id === draft.id && h.version === revision);
    if (!item || item.status !== "published" || item.visibility !== "public") continue;
    const allowed = item.products.filter((id) => active.has(id));
    if (item.products.length && !allowed.length) continue;
    guides.push(project(item, allowed));
  }
  return { products, guides };
}

function allowedTarget(value: string) {
  try {
    const url = new URL(value);
    const enabled = (process.env.MODEL_ALLOWED_HOSTS || "")
      .toLowerCase()
      .split(",")
      .map((h) => h.trim());
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      enabled.includes(url.host.toLowerCase())
    );
  } catch {
    return false;
  }
}

export function saveSettings(previous: Settings, incoming: Settings) {
  return mapSettings((role) => {
    const { model, url, key, enabled, configured } = incoming[role];
    const retained =
      previous[role].url === url && configured !== false ? previous[role].key : undefined;
    const stored = key ? seal(key, role + ":" + url) : retained;
    if (enabled && (!url || !model || !stored)) {
      throw new SupportError("Enter an endpoint, model and key before enabling " + role + ".");
    }
    if (enabled && !allowedTarget(url)) {
      throw new SupportError("The " + role + " endpoint must be approved in MODEL_ALLOWED_HOSTS.");
    }
    return { model, url, enabled, key: stored };
  });
}

export function active(setting: ModelSetting) {
  return setting.enabled && !!setting.key && !!setting.model && allowedTarget(setting.url);
}

export function modelAccess(settings: Settings): Settings {
  return mapSettings((role) => {
    const item = settings[role];
    const enabled = active(item);
    return {
      model: item.model,
      url: item.url,
      enabled,
      configured: enabled,
      key: enabled ? reveal(item.key!, role + ":" + item.url) : undefined,
    };
  });
}
