"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  BrainCircuit,
  Check,
  ChevronRight,
  CircleCheck,
  Eye,
  KeyRound,
  ListOrdered,
  MessagesSquare,
  Plug,
  Save,
  ScanSearch,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";
import { api } from "../../lib/api";
import { providerOf, providers } from "../../lib/providers";
import type {
  ModelRole,
  ModelSetting,
  ProviderId,
  Settings,
} from "../../lib/types";
import { useAdmin, useUnsaved } from "./context";
import { Button, Header, Modal, Notice } from "./ui";
import "./models.css";

const roles: {
  id: ModelRole;
  title: string;
  description: string;
  icon: LucideIcon;
}[] = [
  {
    id: "chat",
    title: "Chat",
    description: "Match customer questions to support topics.",
    icon: BrainCircuit,
  },
  {
    id: "vision",
    title: "Vision",
    description: "Read product labels and error messages in images.",
    icon: Eye,
  },
  {
    id: "embedding",
    title: "Embedding",
    description: "Find guides by meaning, even when the wording differs.",
    icon: ScanSearch,
  },
  {
    id: "rerank",
    title: "Reranking",
    description: "Sort candidate guides by relevance to the question.",
    icon: ListOrdered,
  },
];
const quickRoles = roles.filter(({ id }) => id !== "rerank");
const providerIds = Object.keys(providers) as ProviderId[];
type TestOutcome = { ok: boolean; message: string };

function endpointIssue(url: string, allowedHosts?: string[]) {
  if (!url) return "";
  try {
    const target = new URL(url);
    if (
      target.protocol === "https:" &&
      !target.username &&
      !target.password &&
      !target.search &&
      !target.hash
    ) {
      if (
        allowedHosts &&
        !allowedHosts.some(
          (host) => host.toLowerCase() === target.host.toLowerCase(),
        )
      ) {
        return `Ask your administrator to add ${target.host} to MODEL_ALLOWED_HOSTS before testing or enabling this role.`;
      }
      return "";
    }
  } catch {
    // Never echo an invalid URL, which may include credentials.
  }
  return "Use a valid HTTPS base URL without credentials, a query or a fragment.";
}

function preset(
  role: ModelRole,
  provider: ProviderId,
  enabled: boolean,
  key = "",
): ModelSetting {
  const definition = providers[provider];
  return {
    provider,
    model: definition.models[role] ?? "",
    url: definition.url,
    enabled,
    key,
    configured: false,
  };
}

function hasSettings(item: ModelSetting) {
  return !!(
    item.url ||
    item.model ||
    item.configured ||
    item.enabled ||
    item.key
  );
}

export function ModelsPage() {
  const { state, busy, commit, error, clearError } = useAdmin();
  const [settings, setSettings] = useState<Settings>(state.settings);
  const [quickKey, setQuickKey] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [outcomes, setOutcomes] = useState<
    Partial<Record<ModelRole, TestOutcome>>
  >({});
  const [testing, setTesting] = useState<ModelRole>();
  const request = useRef<AbortController | null>(null);
  const [applied, setApplied] = useState(false);
  const dirty = roles.some(
    ({ id }) =>
      JSON.stringify(settings[id]) !== JSON.stringify(state.settings[id]),
  );
  const pending = dirty || !!quickKey;
  // Keep blank roles untouched on the wire. The suggested preset is only materialized
  // when the administrator edits that role or explicitly applies the quick setup.
  function displaySetting(id: ModelRole) {
    const item = settings[id];
    return id !== "rerank" && item === state.settings[id] && !hasSettings(item)
      ? preset(id, "openai", false)
      : item;
  }
  const occupied = quickRoles.filter(
    ({ id }) =>
      hasSettings(settings[id]) ||
      hasSettings(state.settings[id]) ||
      settings[id] !== state.settings[id],
  );
  const locked = busy || !!testing;
  const quickHostIssue = endpointIssue(
    providers.openai.url,
    state.allowedHosts,
  );

  useUnsaved(pending);
  useEffect(() => () => request.current?.abort(), []);

  function reset() {
    clearError();
    setSettings(state.settings);
    setQuickKey("");
    setOutcomes({});
    setApplied(false);
  }

  function update(role: ModelRole, patch: Partial<ModelSetting>) {
    clearError();
    setApplied(false);
    setOutcomes((old) => ({ ...old, [role]: undefined }));
    const item = displaySetting(role);
    setSettings((current) => {
      // Never carry a newly entered key or a saved-key reference to another endpoint.
      const changedTarget =
        (patch.url !== undefined && patch.url !== item.url) ||
        (patch.provider !== undefined && patch.provider !== providerOf(item));
      return {
        ...current,
        [role]: {
          ...item,
          ...patch,
          ...(changedTarget ? { key: "", configured: false } : {}),
        },
      };
    });
  }

  function applyQuickSetup() {
    const fresh = quickKey.trim();
    if (!fresh || locked) return;
    const next = { ...settings };
    for (const { id } of quickRoles)
      next[id] = preset(id, "openai", true, fresh);
    clearError();
    setSettings(next);
    setOutcomes((old) => ({ rerank: old.rerank }));
    setQuickKey("");
    setConfirm(false);
    setApplied(true);
  }

  async function test(role: ModelRole) {
    if (request.current || busy) return;
    const controller = new AbortController();
    request.current = controller;
    setTesting(role);
    clearError();
    setOutcomes((old) => ({ ...old, [role]: undefined }));
    try {
      const result = await api(
        "testModel",
        { role, setting: settings[role] },
        controller.signal,
      );
      setOutcomes((old) => ({
        ...old,
        [role]: {
          ok: true,
          message: `Connection successful · ${result.latencyMs} ms`,
        },
      }));
    } catch (err) {
      if (!controller.signal.aborted) {
        const message =
          err instanceof Error
            ? err.message
            : "Connection failed. Check the settings and try again.";
        setOutcomes((old) => ({ ...old, [role]: { ok: false, message } }));
      }
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setTesting(undefined);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!dirty || locked || quickKey) return;
    const saved = await commit("models", { settings }, "Model settings saved.");
    if (saved) {
      setSettings(saved.settings);
      setApplied(false);
    }
  }

  return (
    <div className="ua-models" data-unsaved={pending}>
      <Header
        title="AI models"
        subtitle="Choose a provider for each role. Disabled roles use built-in matching."
      >
        <a className="ua-btn" href="#test" title="Try a support question">
          <MessagesSquare size={16} /> Test chat <ChevronRight size={15} />
        </a>
      </Header>
      <div className="ua-stack">
        <section
          className="ua-panel ua-pad ua-model-quick"
          aria-labelledby="quick-setup"
        >
          <div className="ua-actions">
            <KeyRound size={19} />
            <h2 id="quick-setup">OpenAI quick setup</h2>
          </div>
          <p>
            Enter one new key for Chat, Vision and Embedding. Reranking stays
            unchanged.
          </p>
          <div className="ua-model-defaults">
            <span>
              Chat &amp; Vision <strong>{providers.openai.models.chat}</strong>
            </span>
            <span>
              Embedding <strong>{providers.openai.models.embedding}</strong>
            </span>
          </div>
          <div className="ua-model-quick-row">
            <input
              type="password"
              autoComplete="off"
              spellCheck={false}
              placeholder="Enter a new OpenAI API key"
              aria-label="New OpenAI API key"
              maxLength={4096}
              value={quickKey}
              disabled={locked}
              onChange={(e) => {
                setQuickKey(e.target.value.trim());
                setApplied(false);
              }}
            />
            <Button
              variant="primary"
              disabled={locked || !quickKey}
              onClick={() =>
                occupied.length ? setConfirm(true) : applyQuickSetup()
              }
            >
              Apply to 3 roles
            </Button>
          </div>
          {quickHostIssue && <small>{quickHostIssue}</small>}
          {applied ? (
            <div className="ua-model-applied" role="status">
              <Check size={16} />
              Applied to three roles. Save to activate.
            </div>
          ) : (
            <small>
              No requests or changes to the server until you test or save.
            </small>
          )}
        </section>

        <div className="ua-model-privacy">
          <ShieldCheck size={18} />
          <div>
            <p>
              Enabled providers may receive questions, images or guide text.
              Saved keys stay on the server. Each connection test sends a sample
              request and may incur charges.
            </p>
            <details>
              <summary>
                Approved hosts{" "}
                {state.allowedHosts && `(${state.allowedHosts.length})`}
              </summary>
              <p>
                {state.allowedHosts?.length
                  ? state.allowedHosts.join(", ")
                  : state.allowedHosts
                    ? "No approved hosts."
                    : "The server verifies each host."}
              </p>
              <p>
                Use HTTPS and list each host in <code>MODEL_ALLOWED_HOSTS</code>
                . Changing a provider or URL clears the key for that role.
              </p>
            </details>
          </div>
        </div>

        <form className="ua-stack" onSubmit={submit} autoComplete="off">
          <div className="ua-grid">
            {roles.map(({ id, title, description, icon: Icon }) => {
              const item = displaySetting(id);
              const saved = state.settings[id];
              const provider = providerOf(item);
              const hasSaved =
                !!saved.configured &&
                item.configured !== false &&
                item.url === saved.url &&
                providerOf(saved) === provider;
              const issue = endpointIssue(item.url, state.allowedHosts);
              const result = outcomes[id];
              const canTest =
                !!item.url &&
                !issue &&
                !!item.model.trim() &&
                (!!item.key?.trim() || hasSaved);
              return (
                <section
                  key={id}
                  className="ua-panel ua-pad ua-model-role"
                  aria-labelledby={`role-${id}`}
                >
                  <div>
                    <div className="ua-spread">
                      <div className="ua-actions">
                        <span className="ua-icon">
                          <Icon size={19} />
                        </span>
                        <h2 id={`role-${id}`}>{title}</h2>
                      </div>
                      <label className="ua-check ua-model-enable">
                        <input
                          type="checkbox"
                          role="switch"
                          aria-label={`Enable ${title}`}
                          disabled={locked}
                          checked={item.enabled}
                          onChange={(e) =>
                            update(id, { enabled: e.target.checked })
                          }
                        />
                        {item.enabled ? "Enabled" : "Disabled"}
                      </label>
                    </div>
                    <p className="ua-muted">{description}</p>
                  </div>
                  <div className="ua-model-fields">
                    <label className="ua-field">
                      Provider
                      <select
                        disabled={locked}
                        value={provider}
                        aria-label={`${title} provider`}
                        onChange={(e) =>
                          update(
                            id,
                            preset(
                              id,
                              e.target.value as ProviderId,
                              item.enabled,
                            ),
                          )
                        }
                      >
                        {providerIds
                          .filter(
                            (p) =>
                              p === "custom" ||
                              !!providers[p].models[id] ||
                              p === provider,
                          )
                          .map((p) => (
                            <option key={p} value={p}>
                              {providers[p].name}
                            </option>
                          ))}
                      </select>
                    </label>
                    <label className="ua-field">
                      Model ID
                      <input
                        aria-label={`${title} model ID`}
                        placeholder="Model name"
                        maxLength={180}
                        spellCheck={false}
                        disabled={locked}
                        required={item.enabled}
                        value={item.model}
                        onChange={(e) => update(id, { model: e.target.value })}
                      />
                    </label>
                  </div>
                  <label className="ua-field">
                    Endpoint URL
                    <input
                      aria-label={`${title} endpoint URL`}
                      type="url"
                      placeholder="https://provider.example/v1"
                      spellCheck={false}
                      maxLength={500}
                      value={item.url}
                      required={item.enabled}
                      disabled={locked}
                      readOnly={
                        provider === "openai" || provider === "deepseek"
                      }
                      onChange={(e) => update(id, { url: e.target.value })}
                    />
                    {provider === "qwen" && (
                      <small>
                        For a new workspace, use your regional base URL, such as{" "}
                        <code>
                          https://{"{WorkspaceId}"}
                          .ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1
                        </code>
                        . Replace the workspace ID and approve that exact host.
                      </small>
                    )}
                    {issue && <small className="ua-model-issue">{issue}</small>}
                  </label>
                  <label className="ua-field">
                    <span className="ua-spread">
                      API key
                      {hasSaved && !item.key && (
                        <span className="ua-model-saved">
                          <CircleCheck size={14} /> Key saved
                        </span>
                      )}
                    </span>
                    <input
                      aria-label={`${title} API key`}
                      type="password"
                      autoComplete="off"
                      maxLength={4096}
                      spellCheck={false}
                      value={item.key || ""}
                      disabled={locked}
                      required={item.enabled && !hasSaved}
                      placeholder={
                        hasSaved
                          ? "Leave blank to retain saved key"
                          : "Enter a key"
                      }
                      onChange={(e) =>
                        update(id, { key: e.target.value.trim() })
                      }
                    />
                    {saved.configured && !hasSaved && !item.key && (
                      <small className="ua-model-issue">
                        Saving will remove the previous key.
                      </small>
                    )}
                  </label>
                  <div className="ua-model-test">
                    <div className="ua-spread">
                      <Button
                        busy={testing === id}
                        disabled={locked || !canTest}
                        icon={Plug}
                        aria-label={`Test ${title} connection`}
                        onClick={() => test(id)}
                      >
                        {testing === id ? "Testing…" : "Test connection"}
                      </Button>
                      {hasSaved && !item.key && (
                        <Button
                          disabled={locked}
                          variant="quiet"
                          onClick={() =>
                            update(id, {
                              key: "",
                              configured: false,
                              enabled: false,
                            })
                          }
                        >
                          Clear saved key
                        </Button>
                      )}
                      {item.key && (
                        <Button
                          variant="quiet"
                          disabled={locked}
                          onClick={() => update(id, { key: "" })}
                        >
                          Clear new key
                        </Button>
                      )}
                    </div>
                    {result && (
                      <Notice success={result.ok} message={result.message} />
                    )}
                  </div>
                </section>
              );
            })}
          </div>
          <Notice message={error} />
          <div className="ua-model-footer">
            <small aria-live="polite">
              {quickKey
                ? "Apply or clear the quick setup key before saving."
                : dirty
                  ? "Unsaved changes"
                  : "No pending changes"}
            </small>
            <div className="ua-actions">
              <Button disabled={locked || !pending} onClick={reset}>
                Reset
              </Button>
              <Button
                type="submit"
                variant="primary"
                icon={Save}
                busy={busy}
                disabled={locked || !dirty || !!quickKey}
              >
                Save model settings
              </Button>
            </div>
          </div>
        </form>
      </div>

      {confirm && (
        <Modal
          title="Replace existing settings?"
          onClose={() => setConfirm(false)}
        >
          <div className="ua-pad ua-stack">
            <p>
              This replaces providers, model IDs and keys for Chat, Vision and
              Embedding with the OpenAI presets. All three roles will be enabled
              when you save.
            </p>
            <div className="ua-stack">
              {occupied.map(({ id, title }) => (
                <div className="ua-spread" key={id}>
                  <strong>{title}</strong>
                  <span className="ua-muted">
                    {providers[providerOf(settings[id])].name} ·{" "}
                    {settings[id].model || "Custom settings"}
                  </span>
                </div>
              ))}
            </div>
            <p className="ua-muted">
              Reranking stays unchanged. To keep a role as it is, cancel and
              edit the others individually.
            </p>
          </div>
          <div className="ua-modal-foot">
            <Button onClick={() => setConfirm(false)}>Cancel</Button>
            <Button variant="primary" onClick={applyQuickSetup}>
              Replace 3 roles
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}
