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
import type { AdminState, Entry } from "../../lib/types";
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
  if (!entries.length || entries.length > batchSize) return null;
  if (entries.length > 1 && entries.some((e) => e.visibility === "internal")) {
    return <small>Review internal guides individually in the guide editor.</small>;
  }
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
                  : entries[0].visibility === "internal"
                    ? "Confirm you checked the guide against its source, including the products and safety notes. The guide will remain internal."
                    : "Confirm you checked each guide against its source, including the products, safety notes and visibility."}
            </p>
            <ul className="ua-confirm-list">
              {entries.map((e) => (
                <li key={e.id}>
                  <strong>{e.title || "Untitled guide"}</strong>
                  <small>
                    {e.sourceName} · {e.section}
                  </small>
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
              This uploader extracts text only. Check each section against the original and add
              illustrations in the guide editor. New drafts are internal by default.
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
              All sections are saved as drafts. Reviewing an internal guide keeps it private. Only
              reviewed public guides can be published.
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

const batchSize = 100;
const natural = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
export const defaultFilters = {
  query: "",
  product: "",
  source: "",
  status: "",
  visibility: "",
  sort: "updated",
  page: 0,
};
type Filters = typeof defaultFilters;
type LibraryProps = { filters: Filters; setFilters: (next: Filters) => void };

function documentName(e: Entry) {
  return e.sourceName || "Unnamed document";
}

function filteredEntries(state: AdminState, filters: Filters) {
  const { source, product, visibility, status, sort } = filters;
  const query = filters.query.trim().toLowerCase();
  return state.entries
    .filter((e) => {
      if (source && documentName(e) !== source) return false;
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
      return (
        !query ||
        [e.title, documentName(e), e.section, ...e.keywords, ...e.codes]
          .join(" ")
          .toLowerCase()
          .includes(query)
      );
    })
    .sort((a, b) => {
      const byDocument = natural.compare(documentName(a), documentName(b));
      const bySection = natural.compare(a.section, b.section);
      if (sort === "updated")
        return b.updatedAt.localeCompare(a.updatedAt) || byDocument || bySection;
      return (
        (sort === "reverse" ? -byDocument : byDocument) ||
        bySection ||
        natural.compare(a.title, b.title)
      );
    });
}

function LibraryToolbar({ filters, setFilters, count }: LibraryProps & { count: number }) {
  const { state } = useAdmin();
  const names = [...new Set(state.entries.map(documentName))].sort(natural.compare);
  function change(patch: Partial<Filters>) {
    setFilters({ ...filters, ...patch, page: 0 });
  }
  const active =
    filters.query || filters.source || filters.product || filters.status || filters.visibility;
  return (
    <div className="ua-toolbar ua-filters">
      <SearchBox
        value={filters.query}
        onChange={(query) => change({ query })}
        placeholder="Search documents, guides or error codes"
      />
      <select
        aria-label="Filter by source document"
        title={filters.source || "All source documents"}
        value={filters.source}
        onChange={(e) => change({ source: e.target.value })}
      >
        <option value="">All source documents</option>
        {names.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
      </select>
      <select
        aria-label="Sort guides and documents"
        value={filters.sort}
        onChange={(e) => change({ sort: e.target.value })}
      >
        <option value="updated">Recently updated</option>
        <option value="document">Document A–Z</option>
        <option value="reverse">Document Z–A</option>
      </select>
      <div className="ua-filter-row">
        <select
          value={filters.product}
          onChange={(e) => change({ product: e.target.value })}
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
          value={filters.status}
          onChange={(e) => change({ status: e.target.value })}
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
          value={filters.visibility}
          onChange={(e) => change({ visibility: e.target.value })}
          aria-label="Filter by visibility"
        >
          <option value="">All visibility</option>
          <option value="public">Public</option>
          <option value="internal">Internal</option>
        </select>
        {active && (
          <Button variant="quiet" icon={X} onClick={() => setFilters(defaultFilters)}>
            Clear filters
          </Button>
        )}
        <small className="ua-count" role="status">
          {count} {count === 1 ? "guide" : "guides"}
        </small>
      </div>
    </div>
  );
}

export function Documents({ upload, filters, setFilters }: LibraryProps & { upload: boolean }) {
  const { state } = useAdmin();
  const entries = filteredEntries(state, filters);
  const groups = new Map<string, Entry[]>();
  for (const e of entries) {
    const name = documentName(e);
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name)!.push(e);
  }
  return (
    <>
      <Header
        title="Documents"
        subtitle="Import source text and review the guide created for each section."
      >
        <a className="ua-link ua-back" href="/sample-sops.txt" download>
          <Download size={15} />
          Sample SOPs
        </a>
        <a className="ua-btn ua-primary" href="#documents/upload">
          <Upload size={16} />
          Import document
        </a>
      </Header>
      <div className="ua-panel">
        <LibraryToolbar filters={filters} setFilters={setFilters} count={entries.length} />
        {!groups.size && (
          <Empty
            icon={FileText}
            title={state.entries.length ? "No matching documents" : "No documents yet"}
          />
        )}
        {[...groups].map(([name, entries]) => (
          <details
            key={name}
            className="ua-document"
            open={filters.query.trim() || filters.source ? true : undefined}
          >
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
                  <small>
                    {e.section} · {productText(state, e.products)} · {labelText(e.visibility)}
                  </small>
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

export function Guides({ filters, setFilters }: LibraryProps) {
  const { state } = useAdmin();
  const [selected, setSelected] = useState<string[]>([]);
  const matches = filteredEntries(state, filters);
  const pages = Math.max(1, Math.ceil(matches.length / batchSize));
  const current = Math.min(filters.page, pages - 1);
  const visible = matches.slice(current * batchSize, (current + 1) * batchSize);
  const eligible = visible.filter((e) => e.visibility === "public");
  const checked = eligible.filter((e) => selected.includes(e.id));
  const all = !!eligible.length && eligible.length === checked.length;
  function update(next: Filters) {
    setSelected([]);
    setFilters(next);
  }
  return (
    <>
      <Header
        title="Guides"
        subtitle="Review internal drafts individually. Batch actions apply only to public guides on this page."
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
        <LibraryToolbar filters={filters} setFilters={update} count={matches.length} />
        {pages > 1 && (
          <div className="ua-pages ua-spread">
            <small>
              Page {current + 1} of {pages} · Up to {batchSize} guides per page
            </small>
            <div className="ua-actions">
              <Button disabled={!current} onClick={() => update({ ...filters, page: current - 1 })}>
                Previous
              </Button>
              <Button
                disabled={current + 1 >= pages}
                onClick={() => update({ ...filters, page: current + 1 })}
              >
                Next
              </Button>
            </div>
          </div>
        )}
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
                      aria-label="Select public guides on this page"
                      title="Select public guides on this page"
                      disabled={!eligible.length}
                      checked={all}
                      ref={(node) => {
                        if (node) node.indeterminate = !!checked.length && !all;
                      }}
                      onChange={() => setSelected(all ? [] : eligible.map((e) => e.id))}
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
                        disabled={
                          e.visibility === "internal" ||
                          (!selected.includes(e.id) && checked.length >= batchSize)
                        }
                        title={
                          e.visibility === "internal"
                            ? "Open the guide to review it individually"
                            : undefined
                        }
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
                        {documentName(e)} · {e.section} · v{e.version} · {labelText(e.mode)}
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
                        {e.visibility === "internal" && e.status === "draft" ? "Review" : "Edit"}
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
