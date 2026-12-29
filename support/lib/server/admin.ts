import { enrichDrafts, infer, privateSearch } from "../inference";
import { reply } from "../engine";
import { prepareSetting, unlockSetting } from "./model-config";
import { probe } from "./model-client";
import type { Entry, Product } from "../types";
import { SupportError, digest } from "./security";
import { parse, schema } from "./validation";
import {
  active,
  adminView,
  loadWorkspace,
  modelAccess,
  saveSettings,
  released,
  testCorpus,
  updateWorkspace,
  type Workspace,
} from "./workspace";

function assertAdmin(state: Workspace, token: string) {
  if (state.revoked[digest(token)]) throw new SupportError("Please sign in again.", 401);
}

function trace(state: Workspace, action: string, detail: string) {
  state.audit.unshift({
    action,
    detail: detail.slice(0, 600),
    at: new Date().toISOString(),
  });
  state.audit.length = Math.min(500, state.audit.length);
}

export async function loginState() {
  return updateWorkspace((state) => {
    trace(state, "Sign in", "Administrator");
    return adminView(state);
  });
}

export async function logout(token: string) {
  await updateWorkspace((state) => {
    state.revoked[digest(token)] = Date.now() + 8 * 3600_000;
    trace(state, "Sign out", "Administrator");
  });
}

function conflict(): never {
  throw new SupportError("This revision has changed. Reload the workspace before continuing.", 409);
}

function verifyProductLinks(state: Workspace, entry: Entry, checkActive = false) {
  const ids = new Set(state.products.filter((p) => !checkActive || p.active).map((p) => p.id));
  if (entry.products.some((id) => !ids.has(id))) {
    throw new SupportError(
      checkActive ? "Choose active products before publishing." : "Select a known product.",
    );
  }
}

function readyForReview(state: Workspace, entry: Entry) {
  verifyProductLinks(state, entry);
  if (!entry.title || !entry.summary || !entry.sourceName || !entry.section) {
    throw new SupportError("Add a title, summary, source name and section before review.");
  }
  if (
    (entry.mode !== "answer" && !entry.steps.length) ||
    entry.steps.some((s) => !s.title || !s.body)
  ) {
    throw new SupportError("Complete the step titles and instructions before review.");
  }
}

function saveRevision(state: Workspace, incoming: Entry) {
  verifyProductLinks(state, incoming);
  const index = state.entries.findIndex((e) => e.id === incoming.id);
  const previous = state.entries[index];
  if (previous && previous.version !== incoming.version) conflict();
  const entry: Entry = {
    ...incoming,
    products: [...new Set(incoming.products)],
    version: (previous?.version ?? 0) + 1,
    status: "draft",
    updatedAt: new Date().toISOString(),
  };
  if (previous) {
    state.history.unshift(previous);
    state.entries[index] = entry;
  } else state.entries.unshift(entry);
  // An internal designation must revoke the entire public entry immediately.
  if (entry.visibility === "internal") delete state.live[entry.id];
  return entry;
}

function editReleases(state: Workspace, action: "review" | "publish" | "withdraw", data: unknown) {
  const { ids, versions } = parse(schema[action], data);
  const changes = [...new Set(ids)].map((id) => {
    const entry = state.entries.find((e) => e.id === id);
    if (!entry || (versions && versions[id] !== entry.version)) conflict();
    if (action === "review") {
      if (entry.status === "published")
        throw new SupportError("Save a new draft before reviewing a published entry.");
      readyForReview(state, entry);
    } else if (action === "publish") {
      if (entry.visibility !== "public" || entry.status !== "reviewed") {
        throw new SupportError("Only reviewed public entries can be published.");
      }
      readyForReview(state, entry);
      verifyProductLinks(state, entry, true);
    }
    return entry;
  });
  // All preconditions are checked first. No partial release on batch errors.
  for (const entry of changes) {
    if (action === "review") entry.status = "reviewed";
    if (action === "publish") {
      state.live[entry.id] = entry.version;
      entry.status = "published";
    }
    if (action === "withdraw") {
      delete state.live[entry.id];
      entry.status = "withdrawn";
    }
    entry.updatedAt = new Date().toISOString();
  }
  trace(
    state,
    { review: "Reviewed", publish: "Published", withdraw: "Withdrawn" }[action],
    changes.map((e) => e.id + " v" + e.version).join(", "),
  );
}

function saveProduct(state: Workspace, product: Product) {
  const keys = (item: Product) =>
    [item.name, item.id, ...item.aliases].map((s) => s.toLowerCase().replace(/[\s_-]+/g, ""));
  const aliases = new Set(keys(product));
  if (state.products.some((p) => p.id !== product.id && keys(p).some((s) => aliases.has(s)))) {
    throw new SupportError("A product name or alias is already in use.");
  }
  const index = state.products.findIndex((p) => p.id === product.id);
  if (index === -1) state.products.push(product);
  else state.products[index] = product;
  trace(state, "Product saved", product.name + (product.active ? " · enabled" : " · disabled"));
}

function apply(state: Workspace, op: string, data: unknown) {
  switch (op) {
    case "import": {
      const { entries } = parse(schema.import, data);
      for (const entry of entries) {
        if (state.entries.some((e) => e.id === entry.id))
          throw new SupportError("An imported ID already exists. Choose fresh identifiers.", 409);
        saveRevision(state, entry);
      }
      trace(state, "Drafts imported", entries.length + " draft(s)");
      break;
    }
    case "stageRevisions": {
      // A publication candidate is always a new draft. Keep the source, model
      // scope and history on the server, regardless of the client payload.
      const { entries } = parse(schema.stageRevisions, data);
      const seen = new Set<string>();
      for (const candidate of entries) {
        const original = state.entries.find((e) => e.id === candidate.id);
        if (
          !original ||
          seen.has(candidate.id) ||
          original.version !== candidate.version ||
          original.status !== "draft" ||
          original.visibility !== "internal" ||
          state.live[original.id]
        )
          conflict();
        seen.add(candidate.id);
        const revision = saveRevision(state, {
          ...original,
          ...candidate,
          warning: candidate.warning,
          visibility: "public",
        });
        readyForReview(state, revision);
      }
      trace(state, "Public drafts prepared", entries.length + " revisions awaiting review");
      break;
    }
    case "save": {
      const entry = saveRevision(state, parse(schema.save, data).entry);
      trace(state, "Draft saved", entry.id + " v" + entry.version + " · " + entry.visibility);
      break;
    }
    case "review":
    case "publish":
    case "withdraw":
      editReleases(state, op, data);
      break;
    case "rollback": {
      const { id, version } = parse(schema.rollback, data);
      const entry = state.entries.find((e) => e.id === id);
      const from = state.history.find((e) => e.id === id && e.version === version);
      if (!entry || !from) throw new SupportError("Revision not found.", 404);
      // Restoration is never an implicit publication.
      const restored = saveRevision(state, { ...from, version: entry.version });
      trace(state, "Revision restored as draft", id + " v" + version + " → v" + restored.version);
      break;
    }
    case "contacts":
      state.contacts = parse(schema.contacts, data).contacts;
      trace(state, "Contact channels updated", "Support contacts");
      break;
    case "product":
      saveProduct(state, parse(schema.product, data).product);
      break;
    case "models":
      state.settings = saveSettings(state.settings, parse(schema.models, data).settings);
      trace(state, "Model settings updated", "Credentials hidden");
      break;
    case "issue": {
      const { id, status } = parse(schema.issue, data);
      const item = state.issues.find((i) => i.id === id);
      if (!item) throw new SupportError("Issue not found.", 404);
      item.status = status;
      item.updatedAt = new Date().toISOString();
      trace(state, "Issue updated", id + " · " + status);
      break;
    }
    default:
      throw new SupportError("Operation not found.", 404);
  }
}

export async function administrativeOperation(op: string, data: unknown, token: string) {
  if (op === "revision") {
    const snapshot = await loadWorkspace();
    assertAdmin(snapshot, token);
    const { id, version } = parse(schema.rollback, data);
    const revision = snapshot.history.find((item) => item.id === id && item.version === version);
    if (!revision) throw new SupportError("Revision not found.", 404);
    return revision;
  }
  if (op === "testModel" || op === "testTurn") {
    const snapshot = await loadWorkspace();
    assertAdmin(snapshot, token);
    if (op === "testModel") {
      const { role, setting } = parse(schema.testModel, data);
      const prepared = prepareSetting(role, snapshot.settings[role], { ...setting, enabled: true });
      return probe(role, unlockSetting(role, prepared));
    }
    const request = parse(schema.testTurn, data);
    const turn = parse(schema.turn, request.turn);
    const settings = modelAccess(snapshot.settings);
    const internal = request.mode === "private";
    if (
      !settings.chat.enabled &&
      !settings.vision.enabled &&
      (internal || (!settings.embedding.enabled && !settings.rerank.enabled))
    )
      throw new SupportError("Enable and save a model in AI models first.");
    if (turn.image && !settings.vision.enabled)
      throw new SupportError("Enable Vision before sending an image.");
    const corpus = internal ? testCorpus : released;
    const { products, guides } = corpus(snapshot);
    const diagnostics: string[] = [];
    const search = internal ? privateSearch : infer;
    const input = await search(turn, products, guides, settings, diagnostics);
    const fresh = await loadWorkspace();
    assertAdmin(fresh, token);
    const current = corpus(fresh);
    return { reply: reply(input, current.products, current.guides), diagnostics };
  }
  if (op === "admin" || (op === "import" && process.env.AI_IMPORT === "1")) {
    const snapshot = await loadWorkspace();
    assertAdmin(snapshot, token);
    if (op === "admin") return adminView(snapshot);
    if (active(snapshot.settings.chat)) {
      const { entries } = parse(schema.import, data);
      // Authorized private parsing is explicitly opt-in and outside the database lock.
      data = {
        entries: await enrichDrafts(entries, modelAccess(snapshot.settings)),
      };
    }
  }
  return updateWorkspace((state) => {
    assertAdmin(state, token);
    apply(state, op, data);
    const view = adminView(state);
    // Bound preview responses to the deployment transport limit. Reserve room
    // for issues and audit data to avoid locking administrators out.
    if (
      ["save", "import", "stageRevisions", "rollback", "product"].includes(op) &&
      Buffer.byteLength(JSON.stringify({ ...view, audit: [], issues: [] })) > 3_400_000
    ) {
      throw new SupportError(
        "Preview workspace capacity reached. Use smaller images or fewer entries.",
        413,
      );
    }
    return view;
  });
}
