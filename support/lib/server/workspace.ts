import { products, entries } from "../seed";
import type { AdminState, Entry, Guide, ModelRole, ModelSetting, Settings } from "../types";
import { mutate, read, storage, teamMode } from "./persistence";
import { approvedHosts, prepareSetting, unlockSetting } from "./model-config";
export { active } from "./model-config";

export type Workspace = Omit<AdminState, "history"> & {
  history: Entry[];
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
  const initialEntries = isLive || teamMode ? [] : entries;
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
    history: history.map(({ id, version, updatedAt, visibility }) => ({
      id,
      version,
      updatedAt,
      visibility,
    })),
    issues,
    live,
    products,
    contacts,
    storage,
    audit,
    allowedHosts: approvedHosts(),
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

// Only for an authenticated test. Never pass these projections to the provider matchers.
export function testCorpus(state: Workspace) {
  const products = state.products.filter((p) => p.active);
  const active = new Set(products.map((p) => p.id));
  const guides = state.entries.flatMap((entry) => {
    const allowed = entry.products.filter((id) => active.has(id));
    if (entry.status === "withdrawn" || (entry.products.length && !allowed.length)) return [];
    return [project(entry, allowed)];
  });
  return { products, guides };
}

export function saveSettings(previous: Settings, incoming: Settings) {
  return mapSettings((role) => prepareSetting(role, previous[role], incoming[role]));
}
export function modelAccess(settings: Settings): Settings {
  return mapSettings((role) => unlockSetting(role, settings[role]));
}
