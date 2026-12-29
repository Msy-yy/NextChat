"use client";

import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  Check,
  Eye,
  FileText,
  History,
  ImagePlus,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from "lucide-react";
import type { Entry, Issue, Step } from "../../lib/types";
import { guidePath, liveVersion, productText, splitTags, useAdmin, useUnsaved } from "./context";
import { Status, Workflow } from "./library";
import { Button, dateText, Empty, Header, labelText, Modal, Notice } from "./ui";

function createDraft(issue?: Issue): Entry {
  return {
    id: crypto.randomUUID(),
    version: 0,
    title: issue?.summary.slice(0, 180) || "",
    summary: "",
    products: issue?.product ? [issue.product] : [],
    source: issue?.summary || "",
    sourceName: issue ? "Support question" : "Manual entry",
    section: issue?.id || "1",
    keywords: [],
    codes: [],
    mode: "answer",
    steps: [],
    status: "draft",
    visibility: "internal",
    updatedAt: new Date().toISOString(),
  };
}

export function Preview({ entry }: { entry: Entry }) {
  const { state } = useAdmin();
  return (
    <article className="ua-preview ua-stack">
      <small>
        {labelText(entry.mode)} · {productText(state, entry.products)}
      </small>
      <h2>{entry.title || "Untitled guide"}</h2>
      <p>{entry.summary}</p>
      {entry.warning && <aside>{entry.warning}</aside>}
      {entry.steps.map((s, index) => (
        <section key={index} className="ua-stack">
          <h3>
            {index + 1}. {s.title}
          </h3>
          <p>{s.body}</p>
          {s.image && <img src={s.image} alt={s.title} />}
          {s.check && (
            <div className="ua-actions">
              <Check size={16} />
              {s.check}
            </div>
          )}
        </section>
      ))}
    </article>
  );
}

function Versions({ current, close }: { current: Entry; close: () => void }) {
  const { state, commit, busy, error } = useAdmin();
  const history = state.history
    .filter((e) => e.id === current.id)
    .sort((a, b) => b.version - a.version);
  const [selected, setSelected] = useState(history[0]);
  const live = liveVersion(state, current.id);
  const [revision, setRevision] = useState<Entry>();
  const [loadError, setLoadError] = useState("");
  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    setRevision(undefined);
    setLoadError("");
    api("revision", { id: selected.id, version: selected.version }, controller.signal)
      .then((entry) => {
        if (!controller.signal.aborted) setRevision(entry);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setLoadError("Unable to load this revision. Reopen history to retry.");
      });
    return () => controller.abort();
  }, [selected]);
  const loaded = revision && revision.id === selected?.id && revision.version === selected?.version;
  return (
    <Modal title="Version history" busy={busy} onClose={close} wide>
      <div className="ua-stack ua-pad">
        <div>
          <strong>Current revision · v{current.version}</strong>{" "}
          <small>{dateText(current.updatedAt, true)}</small>
        </div>
        {!history.length ? (
          <Empty icon={History} title="No previous revisions">
            Saved revisions will appear here.
          </Empty>
        ) : (
          <>
            <label className="ua-field">
              Previous revisions
              <select
                value={selected.version}
                onChange={(e) =>
                  setSelected(history.find((h) => h.version === Number(e.target.value))!)
                }
              >
                {history.map((h) => (
                  <option value={h.version} key={h.version}>
                    v{h.version} {live === h.version ? "· Live" : ""} ·{" "}
                    {dateText(h.updatedAt, true)} · {labelText(h.visibility)}
                  </option>
                ))}
              </select>
            </label>
            <div className="ua-version">
              {loaded ? (
                <Preview entry={revision} />
              ) : loadError ? (
                <Notice message={loadError} />
              ) : (
                <p role="status">Loading revision…</p>
              )}
            </div>
            <p className="ua-muted">
              Restoring v{selected.version} creates a new draft.{" "}
              {live &&
                (selected.visibility === "internal"
                  ? "This internal revision will immediately remove the live guide."
                  : `Version ${live} will remain live until you publish or unpublish.`)}
            </p>
            <Notice message={error} />
          </>
        )}
      </div>
      <div className="ua-modal-foot">
        <Button onClick={close} disabled={busy}>
          Close
        </Button>
        {selected && (
          <Button
            variant="primary"
            icon={RotateCcw}
            disabled={!loaded}
            busy={busy}
            onClick={async () => {
              if (
                await commit(
                  "rollback",
                  { id: current.id, version: selected.version },
                  "Restored as a new draft.",
                )
              )
                close();
            }}
          >
            Restore v{selected.version} as draft
          </Button>
        )}
      </div>
    </Modal>
  );
}

function ProductScope({ ids, onChange }: { ids: string[]; onChange: (ids: string[]) => void }) {
  const { state } = useAdmin();
  return (
    <div className="ua-field">
      <span>Products</span>
      <div className="ua-tags" role="group" aria-label="Guide products">
        <button type="button" aria-pressed={!ids.length} onClick={() => onChange([])}>
          All products
        </button>
        {state.products.map((p) => {
          const selected = ids.includes(p.id);
          return (
            <button
              type="button"
              key={p.id}
              aria-pressed={selected}
              disabled={selected && ids.length === 1}
              onClick={() => onChange(selected ? ids.filter((id) => id !== p.id) : [...ids, p.id])}
            >
              {selected && <Check size={13} />}
              {p.name}
              {p.active ? "" : " (inactive)"}
            </button>
          );
        })}
      </div>
      <small>
        {ids.length
          ? "Only selected products are in scope."
          : "Applies to every product, including those added later."}
      </small>
    </div>
  );
}

const illustrations = ["device", "connect", "status", "upload", "app-logs", "device-logs"];
function StepFields({
  step,
  position,
  count,
  update,
  move,
  remove,
  uploading,
  setUploading,
}: {
  step: Step;
  position: number;
  count: number;
  update: (patch: Partial<Step>) => void;
  move: (by: number) => void;
  remove: () => void;
  uploading: boolean;
  setUploading: (value: boolean) => void;
}) {
  const [problem, setProblem] = useState("");
  async function loadImage(file: File) {
    setProblem("");
    setUploading(true);
    try {
      const { compressImage } = await import("../../lib/image");
      const image = await compressImage(file);
      if (image.length > 1_500_000) throw new Error("Choose a smaller screenshot.");
      update({ image });
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Cannot read image.");
    } finally {
      setUploading(false);
    }
  }
  const uploaded = step.image?.startsWith("data:");
  const sourceImage = step.image?.startsWith("/api/support/media/");
  return (
    <section className="ua-step ua-stack">
      <div className="ua-spread">
        <h3>Step {position + 1}</h3>
        <div className="ua-actions">
          <Button
            variant="quiet"
            icon={ArrowUp}
            aria-label={`Move step ${position + 1} up`}
            disabled={!position || uploading}
            onClick={() => move(-1)}
          />
          <Button
            variant="quiet"
            icon={ArrowDown}
            aria-label={`Move step ${position + 1} down`}
            disabled={position === count - 1 || uploading}
            onClick={() => move(1)}
          />
          <Button
            variant="quiet"
            icon={Trash2}
            aria-label={`Remove step ${position + 1}`}
            disabled={uploading}
            onClick={remove}
          />
        </div>
      </div>
      <label className="ua-field">
        Step title
        <input
          maxLength={180}
          value={step.title}
          onChange={(e) => update({ title: e.target.value })}
        />
      </label>
      <label className="ua-field">
        Instructions
        <textarea
          rows={3}
          maxLength={8000}
          value={step.body}
          onChange={(e) => update({ body: e.target.value })}
        />
      </label>
      <label className="ua-field">
        Confirmation or expected result
        <input
          maxLength={1000}
          value={step.check || ""}
          onChange={(e) => update({ check: e.target.value })}
        />
      </label>
      <div className="ua-grid ua-step-image">
        <label className="ua-field">
          Illustration
          <select
            disabled={uploading}
            value={uploaded ? "custom" : step.image || ""}
            onChange={(e) => {
              setProblem("");
              update({ image: e.target.value || undefined });
            }}
          >
            <option value="">No image</option>
            {illustrations.map((name) => (
              <option key={name} value={`/guides/${name}.svg`}>
                {labelText(name)}
              </option>
            ))}
            {sourceImage && <option value={step.image}>Source illustration</option>}
            {uploaded && <option value="custom">Uploaded image</option>}
          </select>
        </label>
        <label className="ua-btn ua-file">
          <ImagePlus size={16} />
          Upload image
          <input
            type="file"
            aria-label={`Upload image for step ${position + 1}`}
            disabled={uploading}
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void loadImage(file);
            }}
          />
        </label>
      </div>
      <Notice message={problem} />
      {step.image && (
        <img className="ua-thumb" src={step.image} alt={step.title || "Step illustration"} />
      )}
    </section>
  );
}

function EditorForm({ initial, issue }: { initial?: Entry; issue?: Issue }) {
  const { state, busy, error, commit, clearError } = useAdmin();
  const [draft, setDraft] = useState<Entry>(() => initial || createDraft(issue));
  const [keywords, setKeywords] = useState(draft.keywords.join(", "));
  const [codes, setCodes] = useState(draft.codes.join(", "));
  const [mode, setMode] = useState<"source" | "preview">("source");
  const [versions, setVersions] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [changed, setChanged] = useState(false);
  const live = liveVersion(state, draft.id);
  useUnsaved(changed);
  function update(patch: Partial<Entry>) {
    setChanged(true);
    setDraft((d) => ({ ...d, ...patch }));
  }
  function moveStep(index: number, by: number) {
    const steps = [...draft.steps];
    [steps[index], steps[index + by]] = [steps[index + by], steps[index]];
    update({ steps });
  }
  async function save() {
    if (
      live &&
      draft.visibility === "internal" &&
      !window.confirm(
        "Saving as internal will immediately remove the published guide from the Help Center. Continue?",
      )
    )
      return;
    const entry = {
      ...draft,
      keywords: splitTags(keywords),
      codes: splitTags(codes),
    };
    const result = await commit("save", { entry }, "Draft saved.");
    if (result) {
      setChanged(false);
      if (!initial) window.setTimeout(() => location.replace(guidePath(entry.id)), 0);
      window.scrollTo(0, 0);
    } else window.scrollTo(0, 0);
  }
  return (
    <div data-unsaved={changed}>
      <a className="ua-back ua-muted" href="#guides">
        <ArrowLeft size={15} />
        All guides
      </a>
      <Header
        title={initial ? "Guide editor" : "New guide"}
        subtitle={
          initial
            ? `Revision ${initial.version} · Updated ${dateText(initial.updatedAt, true)}`
            : "Create a draft from a verified source."
        }
      >
        {draft.visibility === "internal" && <span className="ua-badge">Internal only</span>}
        {initial && <Status entry={initial} />}
        {live && (
          <a
            className="ua-btn"
            href={`/?guide=${encodeURIComponent(draft.id)}`}
            target="_blank"
            rel="noreferrer"
          >
            View live <ArrowUpRight size={15} />
          </a>
        )}
        {initial && (
          <Button
            icon={History}
            disabled={busy || changed}
            onClick={() => {
              clearError();
              setVersions(true);
            }}
          >
            History
          </Button>
        )}
      </Header>
      <div className="ua-editor-bar ua-panel ua-spread">
        <div className="ua-actions">
          <Button
            icon={Save}
            variant={changed || !initial ? "primary" : "default"}
            disabled={(!changed && !!initial) || uploading}
            busy={busy}
            onClick={save}
          >
            Save draft
          </Button>
          {initial && !changed && <Workflow entries={[initial]} />}
          {changed && (
            <small>
              {live
                ? draft.visibility === "internal"
                  ? "Saving will take the live guide offline."
                  : `v${live} stays live until republished.`
                : "Unsaved changes"}
            </small>
          )}
        </div>
        <div className="ua-tabs">
          <button aria-pressed={mode === "source"} onClick={() => setMode("source")}>
            <FileText size={14} />
            Source
          </button>
          <button aria-pressed={mode === "preview"} onClick={() => setMode("preview")}>
            <Eye size={14} />
            Preview
          </button>
        </div>
      </div>
      <div className="ua-editor">
        <section className="ua-panel ua-source">
          <div className="ua-panel-head">
            <h2>{mode === "source" ? "Source text" : "Guide preview"}</h2>
            {mode === "source" && initial?.sourceUrl?.startsWith("https://drive.google.com/") && (
              <a
                className="ua-link ua-back"
                href={initial.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                referrerPolicy="no-referrer"
              >
                Open original <ArrowUpRight size={14} />
              </a>
            )}
          </div>
          <div className="ua-pad ua-stack">
            {mode === "source" ? (
              <>
                {draft.reviewNotes?.length ? (
                  <aside className="ua-source-checks">
                    <strong>Check before publishing</strong>
                    <ul>
                      {draft.reviewNotes.map((note) => (
                        <li key={note}>{note}</li>
                      ))}
                    </ul>
                  </aside>
                ) : null}
                <label className="ua-field">
                  Document name
                  <input
                    maxLength={280}
                    value={draft.sourceName}
                    onChange={(e) => update({ sourceName: e.target.value })}
                  />
                </label>
                <label className="ua-field">
                  Section
                  <input
                    maxLength={250}
                    value={draft.section}
                    onChange={(e) => update({ section: e.target.value })}
                  />
                </label>
                {initial?.source ? (
                  <div className="ua-excerpt">{initial.source}</div>
                ) : (
                  <label className="ua-field">
                    Original text
                    <textarea
                      value={draft.source}
                      rows={12}
                      maxLength={100000}
                      onChange={(e) => update({ source: e.target.value })}
                    />
                  </label>
                )}
                <small>Source text and document details are visible only to administrators.</small>
              </>
            ) : (
              <Preview entry={draft} />
            )}
          </div>
        </section>
        <div className="ua-stack">
          <section className="ua-panel">
            <div className="ua-panel-head">
              <h2>Guide content</h2>
            </div>
            <div className="ua-stack ua-pad">
              <label className="ua-field">
                Guide title
                <input
                  maxLength={180}
                  value={draft.title}
                  onChange={(e) => update({ title: e.target.value })}
                  placeholder="What does this guide help with?"
                />
              </label>
              <div className="ua-grid">
                <label className="ua-field">
                  Visibility
                  <select
                    aria-label="Visibility"
                    value={draft.visibility}
                    onChange={(e) =>
                      update({
                        visibility: e.target.value as Entry["visibility"],
                      })
                    }
                  >
                    <option value="internal">Internal only</option>
                    <option value="public">Public after publishing</option>
                  </select>
                </label>
                <label className="ua-field">
                  Answer format
                  <select
                    value={draft.mode}
                    onChange={(e) => update({ mode: e.target.value as Entry["mode"] })}
                  >
                    <option value="answer">Direct answer</option>
                    <option value="steps">All steps</option>
                    <option value="guided">Guided troubleshooting</option>
                  </select>
                </label>
              </div>
              <ProductScope ids={draft.products} onChange={(products) => update({ products })} />
              <label className="ua-field">
                Summary or answer
                <textarea
                  rows={4}
                  maxLength={6000}
                  value={draft.summary}
                  onChange={(e) => update({ summary: e.target.value })}
                />
              </label>
              <label className="ua-field">
                Safety note
                <textarea
                  rows={2}
                  maxLength={2000}
                  placeholder="Optional warning"
                  value={draft.warning || ""}
                  onChange={(e) => update({ warning: e.target.value })}
                />
              </label>
              <label className="ua-field">
                Keywords
                <input
                  value={keywords}
                  onChange={(e) => {
                    setKeywords(e.target.value);
                    setChanged(true);
                  }}
                  placeholder="Separate keywords with commas"
                />
              </label>
              <label className="ua-field">
                Error codes
                <input
                  value={codes}
                  onChange={(e) => {
                    setCodes(e.target.value);
                    setChanged(true);
                  }}
                  placeholder="Separate codes with commas"
                />
              </label>
            </div>
          </section>
          <section className="ua-panel">
            <div className="ua-panel-head">
              <h2>Steps · {draft.steps.length}</h2>
              <Button
                disabled={uploading || draft.steps.length >= 60}
                icon={Plus}
                onClick={() => update({ steps: [...draft.steps, { title: "", body: "" }] })}
              >
                Add step
              </Button>
            </div>
            {draft.steps.map((step, i) => (
              <StepFields
                key={i}
                step={step}
                position={i}
                count={draft.steps.length}
                uploading={uploading}
                setUploading={setUploading}
                update={(patch) => {
                  setChanged(true);
                  setDraft((d) => ({
                    ...d,
                    steps: d.steps.map((s, index) => (i === index ? { ...s, ...patch } : s)),
                  }));
                }}
                move={(by) => moveStep(i, by)}
                remove={() =>
                  update({
                    steps: draft.steps.filter((_, index) => index !== i),
                  })
                }
              />
            ))}
            {!draft.steps.length && (
              <p className="ua-pad ua-muted">
                {draft.mode === "answer"
                  ? "Steps are optional for a direct answer."
                  : "Add at least one step before review."}
              </p>
            )}
          </section>
          {!!error && <Notice message={error} />}
        </div>
      </div>
      {versions && initial && (
        <Versions
          current={initial}
          close={() => {
            clearError();
            setVersions(false);
          }}
        />
      )}
    </div>
  );
}

export function GuideEditor({ id, issueId }: { id: string; issueId?: string }) {
  const { state } = useAdmin();
  const entry = state.entries.find((e) => e.id === id);
  if (!entry && id !== "new")
    return (
      <Empty icon={BookOpen} title="Guide unavailable">
        <a href="#guides" className="ua-link">
          Return to guides
        </a>
      </Empty>
    );
  return (
    <EditorForm
      key={`${id}-${entry?.version}-${entry?.status}`}
      initial={entry}
      issue={state.issues.find((i) => i.id === issueId)}
    />
  );
}
