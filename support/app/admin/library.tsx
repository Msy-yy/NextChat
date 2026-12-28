"use client";

import { useState } from "react";
import {
  ArrowRight,
  BookOpen,
  CheckCheck,
  Download,
  FilePlus2,
  FileText,
  Globe2,
  LockKeyhole,
  Plus,
  Send,
  Upload,
  X,
} from "lucide-react";
import type { Entry } from "../../lib/types";
import { guidePath, liveVersion, productText, useAdmin } from "./context";
import { Button, dateText, Empty, Header, labelText, Modal, Notice, SearchBox } from "./ui";

export function Status({ entry }: { entry: Entry }) {
  const { state } = useAdmin();
  const live = liveVersion(state, entry.id);
  const color = {
    draft: "ua-amber",
    published: live ? "ua-green" : "",
    reviewed: "ua-blue",
    withdrawn: "",
  }[entry.status];
  return (
    <span className="ua-status">
      <span className={`ua-badge ${color}`}>{labelText(entry.status)}</span>
      {live && live !== entry.version && <small>v{live} live</small>}
    </span>
  );
}

export function Visibility({ value }: { value: Entry["visibility"] }) {
  return (
    <span className="ua-visibility">
      {value === "internal" ? <LockKeyhole size={13} /> : <Globe2 size={13} />}
      {labelText(value)}
    </span>
  );
}

export function Workflow({
  entries,
  onSuccess,
  disabled = false,
}: {
  entries: Entry[];
  onSuccess?: () => void;
  disabled?: boolean;
}) {
  const { state, busy, commit, error, clearError } = useAdmin();
  const [confirm, setConfirm] = useState<"publish" | "withdraw" | "review" | "">("");
  const canReview = entries.every((e) => e.status === "draft" || e.status === "withdrawn");
  const canPublish = entries.every((e) => e.status === "reviewed" && e.visibility === "public");
  const canWithdraw = entries.every((e) => liveVersion(state, e.id));
  const labels = { review: "Mark reviewed", publish: "Publish", withdraw: "Unpublish" };
  if (!entries.length) return null;
  const plural = entries.length > 1;
  function dismiss() {
    setConfirm("");
    clearError();
  }
  async function apply() {
    if (!confirm) return;
    const data = {
      ids: entries.map((e) => e.id),
      versions: Object.fromEntries(entries.map((e) => [e.id, e.version])),
    };
    const done = await commit(
      confirm,
      data,
      `${plural ? entries.length + " guides" : "Guide"} ${confirm === "withdraw" ? "unpublished" : confirm === "publish" ? "published" : "reviewed"}.`,
    );
    if (done) {
      setConfirm("");
      onSuccess?.();
    }
  }
  return (
    <>
      {canReview && (
        <Button
          icon={CheckCheck}
          variant="primary"
          disabled={busy || disabled}
          onClick={() => {
            clearError();
            setConfirm("review");
          }}
        >
          Mark reviewed
        </Button>
      )}
      {canPublish && (
        <Button
          icon={Send}
          variant="primary"
          disabled={busy || disabled}
          onClick={() => {
            clearError();
            setConfirm("publish");
          }}
        >
          Publish
        </Button>
      )}
      {canWithdraw && (
        <Button
          variant="danger"
          disabled={busy || disabled}
          onClick={() => {
            clearError();
            setConfirm("withdraw");
          }}
        >
          Unpublish
        </Button>
      )}
      {!canReview &&
        !canPublish &&
        !canWithdraw &&
        (plural ? (
          <small>
            Select drafts to review, reviewed public guides to publish or live guides to unpublish.
          </small>
        ) : (
          <small>Only reviewed public guides can be published.</small>
        ))}
      {confirm && (
        <Modal title={labels[confirm]} onClose={dismiss} busy={busy}>
          <div className="ua-pad ua-stack">
            <p>
              {confirm === "publish"
                ? "These revisions will be available to customers in the Help Center and chat."
                : confirm === "withdraw"
                  ? "Customers will lose access to these guides. They will need a new review before republication."
                  : "Confirm you checked each guide against its source, including the products, safety notes and visibility."}
            </p>
            <ul className="ua-confirm-list">
              {entries.map((e) => (
                <li key={e.id}>
                  <strong>{e.title || "Untitled guide"}</strong>
                  <small>
                    v{confirm === "withdraw" ? liveVersion(state, e.id) : e.version} ·{" "}
                    {labelText(e.visibility)}
                  </small>
                </li>
              ))}
            </ul>
            <Notice message={error} />
          </div>
          <div className="ua-modal-foot">
            <Button disabled={busy} onClick={dismiss}>
              Cancel
            </Button>
            <Button
              busy={busy}
              variant={confirm === "withdraw" ? "danger" : "primary"}
              onClick={apply}
            >
              {confirm === "review" ? "Confirm review" : labels[confirm]}
              {plural ? ` ${entries.length} guides` : ""}
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}

function ImportDialog() {
  const { state, commit, error, busy, clearError } = useAdmin();
  const [tab, setTab] = useState<"file" | "paste">("file");
  const [file, setFile] = useState<File>();
  const [text, setText] = useState("");
  const [source, setSource] = useState("Pasted document");
  const [drag, setDrag] = useState(false);
  const [preview, setPreview] = useState<Entry[]>([]);
  const [problem, setProblem] = useState("");
  const [parsing, setParsing] = useState(false);
  const [scope, setScope] = useState("");
  const unknown = [
    ...new Set(
      preview
        .flatMap((entry) => entry.products)
        .filter((id) => !state.products.some((p) => p.id === id)),
    ),
  ];
  const [visibility, setVisibility] = useState<Entry["visibility"]>("internal");

  function close() {
    clearError();
    location.replace("#documents");
  }
  async function parse() {
    setProblem("");
    setParsing(true);
    try {
      const { parseFile, splitText } = await import("../../lib/import");
      const entries =
        tab === "file" && file ? await parseFile(file) : splitText(text, source.trim());
      if (!entries.length) throw new Error("No readable text found. Try pasting the text instead.");
      if (entries.length > 50)
        throw new Error("Import up to 50 sections at a time. Please split the document.");
      setPreview(entries);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Could not read this document.");
    } finally {
      setParsing(false);
    }
  }
  async function save() {
    const entries = preview.map((e) => ({
      ...e,
      visibility,
      products: scope ? [scope] : e.products,
    }));
    const result = await commit("import", { entries }, "Document imported. Review the new drafts.");
    if (result)
      location.replace(
        entries.length === 1 && result.entries.some((e) => e.id === entries[0].id)
          ? guidePath(entries[0].id)
          : "#guides/filter/draft",
      );
  }

  return (
    <Modal
      title={preview.length ? "Review import" : "Import document"}
      onClose={close}
      busy={parsing || busy}
      wide
    >
      <div className="ua-pad ua-stack">
        {!preview.length ? (
          <>
            <div className="ua-spread">
              <div className="ua-tabs">
                <button
                  aria-pressed={tab === "file"}
                  disabled={parsing}
                  onClick={() => {
                    setTab("file");
                    setProblem("");
                  }}
                >
                  Upload file
                </button>
                <button
                  aria-pressed={tab === "paste"}
                  disabled={parsing}
                  onClick={() => {
                    setTab("paste");
                    setProblem("");
                  }}
                >
                  Paste text
                </button>
              </div>
              <a className="ua-link ua-back" href="/sample-sops.txt" download>
                <Download size={14} />
                Sample SOPs
              </a>
            </div>
            {tab === "file" ? (
              <label
                className={`ua-drop${drag ? " ua-drag" : ""}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDrag(true);
                }}
                onDragLeave={() => setDrag(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDrag(false);
                  if (!parsing && e.dataTransfer.files[0]) setFile(e.dataTransfer.files[0]);
                }}
              >
                <input
                  type="file"
                  disabled={parsing}
                  accept=".txt,.md,.markdown,.pdf,.docx"
                  onChange={(e) => setFile(e.target.files?.[0])}
                />
                <span className="ua-icon">
                  <Upload size={19} />
                </span>
                <strong>{file ? file.name : "Drop a document here or click to browse"}</strong>
                <small>
                  {file
                    ? "Choose a different file"
                    : "PDF with selectable text, DOCX, TXT or Markdown"}
                </small>
              </label>
            ) : (
              <>
                <label className="ua-field">
                  Document name
                  <input
                    maxLength={280}
                    value={source}
                    onChange={(e) => setSource(e.target.value)}
                  />
                </label>
                <label className="ua-field">
                  Source text
                  <textarea
                    rows={8}
                    placeholder="Paste the document text here…"
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                  />
                </label>
              </>
            )}
            <p className="ua-muted">
              Only extracted text is imported. Check each section against the original and add
              illustrations in the guide editor. Use simulated data in this preview.
            </p>
          </>
        ) : (
          <>
            <p>
              <strong>
                {preview.length} draft{preview.length === 1 ? "" : "s"}
              </strong>{" "}
              from {preview[0].sourceName}
            </p>
            <ul className="ua-confirm-list">
              {preview.map((e) => (
                <li key={e.id}>
                  <strong>{e.title || "Untitled guide"}</strong>
                  <small>
                    {e.section} · {e.steps.length} steps ·{" "}
                    {productText(state, scope ? [scope] : e.products)}
                  </small>
                </li>
              ))}
            </ul>
            <div className="ua-grid">
              <label className="ua-field">
                Product scope
                <select value={scope} onChange={(e) => setScope(e.target.value)}>
                  <option value="">
                    {preview.some((e) => e.products.length)
                      ? "Keep extracted products"
                      : "All products"}
                  </option>
                  {state.products
                    .filter((p) => p.active)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </select>
              </label>
              <label className="ua-field">
                Visibility
                <select
                  aria-label="Visibility"
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as Entry["visibility"])}
                >
                  <option value="internal">Internal only</option>
                  <option value="public">Public after publishing</option>
                </select>
              </label>
            </div>
            {!!unknown.length && !scope && (
              <Notice
                message={`Unrecognized products: ${unknown.join(", ")}. Select a product above or add the missing products before importing.`}
              />
            )}
            <p className="ua-muted">
              All sections are saved as drafts. Review and publish them separately to make them
              available to customers.
            </p>
          </>
        )}
        <Notice message={problem || error} />
      </div>
      <div className="ua-modal-foot">
        <Button
          disabled={parsing || busy}
          onClick={
            preview.length
              ? () => {
                  setPreview([]);
                  clearError();
                }
              : close
          }
        >
          {preview.length ? "Back" : "Cancel"}
        </Button>
        {preview.length ? (
          <Button
            variant="primary"
            busy={busy}
            disabled={!!unknown.length && !scope}
            onClick={save}
          >
            Import {preview.length} draft{preview.length === 1 ? "" : "s"}
          </Button>
        ) : (
          <Button
            variant="primary"
            icon={ArrowRight}
            busy={parsing}
            disabled={tab === "file" ? !file : !source.trim() || !text.trim()}
            onClick={parse}
          >
            Preview drafts
          </Button>
        )}
      </div>
    </Modal>
  );
}

export function Documents({ upload }: { upload: boolean }) {
  const { state } = useAdmin();
  const [query, setQuery] = useState("");
  const groups = new Map<string, Entry[]>();
  for (const e of state.entries) {
    const name = e.sourceName || "Unnamed document";
    if (![name, e.title, e.section].join(" ").toLowerCase().includes(query.toLowerCase().trim()))
      continue;
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name)!.push(e);
  }
  return (
    <>
      <Header
        title="Documents"
        subtitle="Import source text and review the guide created for each section."
      >
        <a className="ua-btn ua-primary" href="#documents/upload">
          <Upload size={16} />
          Import document
        </a>
      </Header>
      <div className="ua-panel">
        <div className="ua-toolbar">
          <SearchBox
            value={query}
            onChange={setQuery}
            placeholder="Search documents and sections"
          />
          <a className="ua-link ua-back" href="/sample-sops.txt" download>
            <Download size={15} />
            Sample SOPs
          </a>
        </div>
        {!groups.size && (
          <Empty icon={FileText} title={query ? "No matching documents" : "No documents yet"} />
        )}
        {[...groups].map(([name, entries]) => (
          <details key={name} className="ua-document" open={query.trim() ? true : undefined}>
            <summary>
              <span className="ua-icon">
                <FileText size={19} />
              </span>
              <span>
                <strong>{name}</strong>
                <small>
                  {entries.length} section{entries.length === 1 ? "" : "s"} ·{" "}
                  {entries.filter((e) => e.status === "draft").length} drafts
                </small>
              </span>
              <Plus size={18} />
            </summary>
            {entries.map((e) => (
              <a className="ua-row" href={guidePath(e.id)} key={e.id}>
                <span>
                  <strong>{e.title || "Untitled guide"}</strong>
                  <small>{e.section}</small>
                </span>
                <Status entry={e} />
                <ArrowRight size={16} />
              </a>
            ))}
          </details>
        ))}
      </div>
      {upload && <ImportDialog />}
    </>
  );
}

export function Guides({ filter }: { filter: string }) {
  const { state } = useAdmin();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState(filter);
  const [product, setProduct] = useState("");
  const [visibility, setVisibility] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const visible = state.entries
    .filter((e) => {
      if (product && e.products.length && !e.products.includes(product)) return false;
      if (visibility && e.visibility !== visibility) return false;
      if (
        status === "live"
          ? !liveVersion(state, e.id)
          : status === "ready"
            ? e.status !== "reviewed" || e.visibility !== "public"
            : status && e.status !== status
      )
        return false;
      return [e.title, e.sourceName, e.section, ...e.keywords, ...e.codes]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase());
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const checked = visible.filter((e) => selected.includes(e.id));
  const all = !!visible.length && visible.length === checked.length;
  return (
    <>
      <Header
        title="Guides"
        subtitle="Review drafts, choose visibility and publish approved revisions."
      >
        <a className="ua-btn" href="#documents/upload">
          <Upload size={16} />
          Import document
        </a>
        <a className="ua-btn ua-primary" href="#guides/new">
          <FilePlus2 size={16} />
          New guide
        </a>
      </Header>
      <section className="ua-panel">
        <div className="ua-toolbar" onChange={() => setSelected([])}>
          <SearchBox value={query} onChange={setQuery} placeholder="Search guides or error codes" />
          <select
            value={product}
            onChange={(e) => setProduct(e.target.value)}
            aria-label="Filter by product"
          >
            <option value="">All products</option>
            {state.products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            aria-label="Filter by status"
          >
            <option value="">All statuses</option>
            {["draft", "reviewed", "ready", "live", "withdrawn"].map((s) => (
              <option key={s} value={s}>
                {s === "ready" ? "Ready to publish" : labelText(s)}
              </option>
            ))}
          </select>
          <select
            value={visibility}
            onChange={(e) => setVisibility(e.target.value)}
            aria-label="Filter by visibility"
          >
            <option value="">All visibility</option>
            <option value="public">Public</option>
            <option value="internal">Internal</option>
          </select>
        </div>
        {!!checked.length && (
          <div className="ua-bulk ua-spread">
            <div className="ua-actions">
              <strong>{checked.length} selected</strong>
              <Button
                icon={X}
                aria-label="Clear selection"
                variant="quiet"
                onClick={() => setSelected([])}
              />
            </div>
            <div className="ua-actions">
              <Workflow entries={checked} onSuccess={() => setSelected([])} />
            </div>
          </div>
        )}
        {visible.length ? (
          <div className="ua-table ua-guide-list">
            <table>
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      aria-label="Select all visible guides"
                      checked={all}
                      ref={(node) => {
                        if (node) node.indeterminate = !!checked.length && !all;
                      }}
                      onChange={() =>
                        setSelected(all ? [] : visible.slice(0, 100).map((e) => e.id))
                      }
                    />
                  </th>
                  <th>Guide</th>
                  <th>Products</th>
                  <th>Visibility</th>
                  <th>Status</th>
                  <th>Updated</th>
                  <th aria-label="Edit guide" />
                </tr>
              </thead>
              <tbody>
                {visible.map((e) => (
                  <tr key={e.id}>
                    <td>
                      <input
                        type="checkbox"
                        checked={selected.includes(e.id)}
                        disabled={!selected.includes(e.id) && checked.length >= 100}
                        aria-label={`Select ${e.title}`}
                        onChange={(ev) =>
                          setSelected(
                            ev.target.checked
                              ? [...selected, e.id]
                              : selected.filter((id) => id !== e.id),
                          )
                        }
                      />
                    </td>
                    <td>
                      <a className="ua-title" href={guidePath(e.id)}>
                        {e.title || "Untitled guide"}
                      </a>
                      <small>
                        v{e.version} · {labelText(e.mode)} · {e.section}
                      </small>
                    </td>
                    <td title={productText(state, e.products)}>
                      {e.products.length > 3
                        ? `${e.products.length} products`
                        : productText(state, e.products)}
                    </td>
                    <td>
                      <Visibility value={e.visibility} />
                    </td>
                    <td>
                      <Status entry={e} />
                    </td>
                    <td className="ua-nowrap">{dateText(e.updatedAt)}</td>
                    <td>
                      <a className="ua-link" href={guidePath(e.id)}>
                        Edit
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty icon={BookOpen} title="No matching guides">
            Try a different search or clear the filters.
          </Empty>
        )}
      </section>
    </>
  );
}
