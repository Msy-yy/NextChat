"use client";

import { useState, type FormEvent } from "react";
import {
  AtSign,
  BrainCircuit,
  CircleCheck,
  Eye,
  ListOrdered,
  MessageCircle,
  MessageSquare,
  Package,
  Pencil,
  Plus,
  Save,
  ScanSearch,
  Ticket,
  type LucideIcon,
} from "lucide-react";
import type { Contacts, ModelRole, ModelSetting, Product } from "../../lib/types";
import { splitTags, useAdmin, useUnsaved } from "./context";
import { Button, Empty, Header, Modal, Notice, SearchBox } from "./ui";

function ProductDialog({ product, close }: { product?: Product; close: () => void }) {
  const { state, busy, commit, error } = useAdmin();
  const [name, setName] = useState(product?.name || "");
  const [aliases, setAliases] = useState(product?.aliases.join(", ") || "");
  const [series, setSeries] = useState(product?.series || "");
  const [active, setActive] = useState(product?.active ?? true);
  const [problem, setProblem] = useState("");
  const id =
    product?.id ||
    name
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "")
      .slice(0, 96);
  async function save(event: FormEvent) {
    event.preventDefault();
    setProblem("");
    if (!id) return setProblem("Include at least one letter or number in the product name.");
    if (!product && state.products.some((p) => p.id === id))
      return setProblem("A product with this identifier already exists.");
    if (
      await commit(
        "product",
        { product: { id, name, series, aliases: splitTags(aliases), active } },
        "Product saved.",
      )
    )
      close();
  }
  return (
    <Modal title={product ? "Edit product" : "New product"} onClose={close} busy={busy}>
      <form onSubmit={save}>
        <div className="ua-stack ua-pad">
          <label className="ua-field">
            Product name
            <input
              value={name}
              maxLength={120}
              onChange={(e) => setName(e.target.value)}
              placeholder="Go2"
              required
            />
            <small>Product ID · {id || "Generated from the name"}</small>
          </label>
          <label className="ua-field">
            Series
            <input
              value={series}
              list="ua-series"
              maxLength={120}
              onChange={(e) => setSeries(e.target.value)}
              placeholder="Quadruped"
              required
            />
          </label>
          <datalist id="ua-series">
            {[...new Set(state.products.map((p) => p.series))].map((s) => (
              <option value={s} key={s} />
            ))}
          </datalist>
          <label className="ua-field">
            Aliases
            <input
              value={aliases}
              onChange={(e) => setAliases(e.target.value)}
              placeholder="Separate names with commas"
            />
            <small>Include spelling variations that customers use in chat.</small>
          </label>
          <label className="ua-check">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
            Active in the Help Center
          </label>
          {!active && (
            <p className="ua-muted">
              Customers won’t be able to select this product. Guides specific to it may become
              unavailable.
            </p>
          )}
          <Notice message={problem || error} />
        </div>
        <div className="ua-modal-foot">
          <Button disabled={busy} onClick={close}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" busy={busy}>
            Save product
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function ProductsPage() {
  const { state, clearError } = useAdmin();
  const [query, setQuery] = useState("");
  const [series, setSeries] = useState("");
  const [dialog, setDialog] = useState<Product | "new" | null>(null);
  const shown = state.products.filter(
    (p) =>
      (!series || p.series === series) &&
      [p.name, p.id, ...p.aliases].join(" ").toLowerCase().includes(query.toLowerCase().trim()),
  );
  return (
    <>
      <Header
        title="Products"
        subtitle="Manage the models customers can select and the names recognized in chat."
      >
        <Button
          icon={Plus}
          variant="primary"
          onClick={() => {
            clearError();
            setDialog("new");
          }}
        >
          New product
        </Button>
      </Header>
      <div className="ua-panel">
        <div className="ua-toolbar">
          <SearchBox value={query} onChange={setQuery} placeholder="Search products or aliases" />
          <select
            aria-label="Filter by series"
            value={series}
            onChange={(e) => setSeries(e.target.value)}
          >
            <option value="">All series</option>
            {[...new Set(state.products.map((p) => p.series))].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>
        {!shown.length ? (
          <Empty icon={Package} title="No matching products" />
        ) : (
          <div className="ua-table ua-product-list">
            <table>
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Series</th>
                  <th>Aliases</th>
                  <th>Guides</th>
                  <th>Status</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {shown.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <strong>{p.name}</strong>
                    </td>
                    <td>{p.series}</td>
                    <td>{p.aliases.join(", ") || "—"}</td>
                    <td>
                      {
                        state.entries.filter((e) => !e.products.length || e.products.includes(p.id))
                          .length
                      }
                    </td>
                    <td>
                      <span className={`ua-badge${p.active ? " ua-green" : ""}`}>
                        {p.active ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td>
                      <Button
                        variant="quiet"
                        icon={Pencil}
                        aria-label={`Edit ${p.name}`}
                        onClick={() => {
                          clearError();
                          setDialog(p);
                        }}
                      >
                        Edit
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {dialog && (
        <ProductDialog
          product={dialog === "new" ? undefined : dialog}
          close={() => {
            clearError();
            setDialog(null);
          }}
        />
      )}
    </>
  );
}

const channels: {
  id: keyof Contacts;
  title: string;
  description: string;
  placeholder: string;
  icon: LucideIcon;
  type: string;
}[] = [
  {
    id: "email",
    title: "Email",
    description: "Support inbox",
    placeholder: "support@example.com",
    icon: AtSign,
    type: "email",
  },
  {
    id: "whatsapp",
    title: "WhatsApp",
    description: "Phone number including country code",
    placeholder: "+1 555 010 1234",
    icon: MessageCircle,
    type: "tel",
  },
  {
    id: "wechat",
    title: "WeChat",
    description: "WeChat ID",
    placeholder: "Support account ID",
    icon: MessageSquare,
    type: "text",
  },
  {
    id: "ticket",
    title: "Support ticket",
    description: "HTTPS link to your ticket form",
    placeholder: "https://example.com/support",
    icon: Ticket,
    type: "url",
  },
];

export function ContactsPage() {
  const { state, commit, busy } = useAdmin();
  const [contacts, setContacts] = useState(state.contacts);
  const dirty = channels.some(({ id }) => state.contacts[id] !== contacts[id]);
  useUnsaved(dirty);
  async function submit(e: FormEvent) {
    e.preventDefault();
    const saved = await commit("contacts", { contacts }, "Contact channels saved.");
    if (saved) setContacts(saved.contacts);
  }
  return (
    <form onSubmit={submit} data-unsaved={dirty}>
      <Header
        title="Contact channels"
        subtitle="Only configured channels can connect customers to support. Clear a field to disable the channel."
      />
      <div className="ua-stack">
        <div className="ua-grid">
          {channels.map(({ id, title, description, placeholder, icon: Icon, type }) => (
            <section className="ua-panel ua-pad ua-stack" key={id}>
              <div className="ua-spread">
                <div className="ua-actions">
                  <span className="ua-icon">
                    <Icon size={19} />
                  </span>
                  <h2>{title}</h2>
                </div>
                <span className={`ua-badge${state.contacts[id] ? " ua-green" : ""}`}>
                  {state.contacts[id] ? "Configured" : "Not configured"}
                </span>
              </div>
              <label className="ua-field">
                {description}
                <input
                  type={type}
                  autoComplete="off"
                  value={contacts[id]}
                  placeholder={placeholder}
                  disabled={busy}
                  onChange={(e) => setContacts({ ...contacts, [id]: e.target.value })}
                />
              </label>
            </section>
          ))}
        </div>
        <div className="ua-actions ua-footer">
          <Button disabled={busy || !dirty} onClick={() => setContacts(state.contacts)}>
            Reset
          </Button>
          <Button type="submit" variant="primary" busy={busy} disabled={!dirty} icon={Save}>
            Save contacts
          </Button>
        </div>
      </div>
    </form>
  );
}

const roles: { id: ModelRole; title: string; description: string; icon: LucideIcon }[] = [
  {
    id: "chat",
    title: "Chat",
    description: "Interpret questions and assist with draft extraction.",
    icon: BrainCircuit,
  },
  {
    id: "vision",
    title: "Vision",
    description: "Read text and codes from customer images.",
    icon: Eye,
  },
  {
    id: "embedding",
    title: "Embedding",
    description: "Find guides with similar meaning.",
    icon: ScanSearch,
  },
  {
    id: "rerank",
    title: "Reranking",
    description: "Order candidate guides by relevance.",
    icon: ListOrdered,
  },
];

export function ModelsPage() {
  const { state, commit, busy, error } = useAdmin();
  const [settings, setSettings] = useState(state.settings);
  const dirty = JSON.stringify(settings) !== JSON.stringify(state.settings);
  useUnsaved(dirty);
  function update(id: ModelRole, patch: Partial<ModelSetting>) {
    setSettings((all) => ({ ...all, [id]: { ...all[id], ...patch } }));
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    const saved = await commit("models", { settings }, "Model settings saved.");
    if (saved) setSettings(saved.settings);
  }
  return (
    <form onSubmit={submit} data-unsaved={dirty}>
      <Header
        title="AI models"
        subtitle="Configure the provider for each role. Leave a role disabled to use the built-in fallback."
      />
      <div className="ua-stack">
        <p className="ua-info">
          Enabled providers may receive customer data for their assigned role. Use HTTPS and an
          approved host in <code>MODEL_ALLOWED_HOSTS</code>. Saved keys stay on the server. Changing
          an endpoint clears its saved key.
        </p>
        <div className="ua-grid">
          {roles.map(({ id, title, description, icon: Icon }) => {
            const item = settings[id];
            const hasKey = item.configured && item.url === state.settings[id].url;
            return (
              <section className="ua-panel ua-pad ua-stack" key={id}>
                <div>
                  <div className="ua-spread">
                    <div className="ua-actions">
                      <span className="ua-icon">
                        <Icon size={19} />
                      </span>
                      <h2>{title}</h2>
                    </div>
                    <label className="ua-check">
                      <input
                        type="checkbox"
                        disabled={busy}
                        checked={item.enabled}
                        aria-label={`Enable ${title}`}
                        onChange={(e) => update(id, { enabled: e.target.checked })}
                      />
                      Enabled
                    </label>
                  </div>
                  <p className="ua-muted" style={{ marginTop: 12 }}>
                    {description}
                  </p>
                </div>
                <label className="ua-field">
                  Endpoint URL
                  <input
                    type="url"
                    placeholder="https://provider.example/v1"
                    disabled={busy}
                    required={item.enabled}
                    value={item.url}
                    onChange={(e) => update(id, { url: e.target.value })}
                  />
                </label>
                <label className="ua-field">
                  Model ID
                  <input
                    placeholder="Model name from your provider"
                    maxLength={180}
                    disabled={busy}
                    required={item.enabled}
                    value={item.model}
                    onChange={(e) => update(id, { model: e.target.value })}
                  />
                </label>
                <label className="ua-field">
                  API key
                  <input
                    type="password"
                    autoComplete="new-password"
                    disabled={busy}
                    required={item.enabled && !hasKey}
                    placeholder={hasKey ? "Leave blank to retain saved key" : "Enter a key"}
                    value={item.key || ""}
                    onChange={(e) => update(id, { key: e.target.value })}
                  />
                </label>
                {hasKey && (
                  <div className="ua-spread">
                    <span className="ua-badge ua-green">
                      <CircleCheck size={13} />
                      Key saved
                    </span>
                    <Button
                      disabled={busy}
                      variant="quiet"
                      onClick={() => update(id, { key: "", configured: false, enabled: false })}
                    >
                      Clear saved key
                    </Button>
                  </div>
                )}
              </section>
            );
          })}
        </div>
        <Notice message={error} />
        <div className="ua-actions ua-footer">
          <Button disabled={busy || !dirty} onClick={() => setSettings(state.settings)}>
            Reset
          </Button>
          <Button type="submit" variant="primary" busy={busy} disabled={!dirty} icon={Save}>
            Save model settings
          </Button>
        </div>
      </div>
    </form>
  );
}
