"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  ImagePlus,
  Laptop,
  ListChecks,
  LoaderCircle,
  LockKeyhole,
  MessagesSquare,
  RotateCcw,
  Search,
  Send,
  Settings2,
  X,
} from "lucide-react";
import { api } from "../../lib/api";
import { reply } from "../../lib/engine";
import type { Entry, Guide, ModelRole, Reply, Turn } from "../../lib/types";
import { guidePath, productName, useAdmin } from "./context";
import { Preview } from "./editor";
import { Status, Visibility } from "./library";
import { Button, Empty, Header, Notice } from "./ui";
import "./test-chat.css";

// This projection is exclusively for the signed-in administrator's local simulation.
// The public catalog and the server-side release pointers remain untouched.
function simulationGuide(entry: Entry): Guide {
  const {
    id,
    version,
    title,
    products,
    summary,
    keywords,
    codes,
    steps,
    warning,
    mode,
    updatedAt,
  } = entry;
  return {
    id,
    version,
    title,
    products: [...products],
    summary,
    keywords: [...keywords],
    codes: [...codes],
    steps: steps.map((step) => ({ ...step })),
    warning,
    mode,
    updatedAt,
  };
}

const modes = [
  { id: "local", title: "Local · drafts", subtitle: "Built-in search only", icon: Laptop },
  {
    id: "private",
    title: "AI · private search",
    subtitle: "Rephrase, then search drafts",
    icon: Search,
  },
  {
    id: "published",
    title: "AI · published",
    subtitle: "Customer matching on live guides",
    icon: BookOpenCheck,
  },
] as const;
type Mode = (typeof modes)[number]["id"];
type Exchange = { input: string; response: Reply; diagnostics: string[]; hasImage: boolean };

export function TestChat() {
  const [mode, setMode] = useState<Mode>("local");
  const [test, setTest] = useState(0);
  return (
    <>
      <Header
        title="Test chat"
        subtitle="Compare guide matching without publishing content or logging customer issues."
      >
        <a className="ua-btn" href="#models">
          <Settings2 size={16} />
          AI settings
        </a>
        <Button icon={RotateCcw} onClick={() => setTest((n) => n + 1)}>
          New test
        </Button>
      </Header>
      <div className="ua-test-modes" role="group" aria-label="Test mode">
        {modes.map(({ id, title, subtitle, icon: Icon }) => (
          <button
            type="button"
            key={id}
            aria-label={title}
            aria-pressed={mode === id}
            onClick={() => setMode(id)}
          >
            <Icon size={18} />
            <span>
              <strong>{title}</strong>
              <small>{subtitle}</small>
            </span>
            {mode === id && <CheckCircle2 size={15} />}
          </button>
        ))}
      </div>
      {/* Always start fresh. Local questions and draft choices must never cross into an AI request. */}
      <TestSession key={mode + test} mode={mode} />
    </>
  );
}

function TestSession({ mode }: { mode: Mode }) {
  const { state } = useAdmin();
  const local = mode === "local";
  const published = mode === "published";
  const guides = useMemo(
    () =>
      !published ? state.entries.filter((e) => e.status !== "withdrawn").map(simulationGuide) : [],
    [state.entries, published],
  );
  const [product, setProduct] = useState("");
  const [question, setQuestion] = useState("");
  const [history, setHistory] = useState<Exchange[]>([]);
  const [image, setImage] = useState("");
  const [preparing, setPreparing] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const last = history.at(-1)?.response;
  const options = last?.options || [];
  const selectedChoice = options.find((option) => option.value === "product:" + product);
  const active = (role: ModelRole) =>
    state.settings[role]?.enabled && state.settings[role]?.configured !== false;
  const vision = active("vision");
  const textEnabled = active("chat") || (published && (active("embedding") || active("rerank")));
  const unavailable = !local && !textEnabled && !vision;
  const needsImage = !local && !textEnabled && !image && !selectedChoice;
  const busy = sending || preparing;
  const validInput = !!question.trim() || !!image || !!selectedChoice;
  const canSubmit = validInput && !busy && !unavailable && !needsImage;

  async function attach(file: File) {
    setError("");
    setPreparing(true);
    try {
      const { compressImage } = await import("../../lib/image");
      setImage(await compressImage(file));
    } catch {
      setError("Could not read this image. Choose a JPEG, PNG or WebP up to 10 MB.");
    } finally {
      setPreparing(false);
    }
  }

  async function run(input: string, turn: Turn, continuing = false, fromChoice = false) {
    if (busy || unavailable || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setError("");
    setSending(true);
    if (!continuing) setHistory([]);
    try {
      // Private clarification options can be verbatim draft titles. Resolve all
      // such choices locally, including any subsequent model clarification.
      const result =
        mode === "local" || (mode === "private" && fromChoice)
          ? {
              reply: reply(turn, state.products, guides),
              diagnostics: local ? [] : ["Selection matched in this browser. No provider request."],
            }
          : await api("testTurn", { mode, turn }, controller.signal);
      if (controller.signal.aborted) return;
      const exchange = {
        input,
        response: result.reply,
        diagnostics: result.diagnostics,
        hasImage: !!turn.image,
      };
      setHistory((previous) => [...(continuing ? previous : []), exchange]);
      setProduct(result.reply.context.product || "");
      setQuestion("");
      setImage("");
    } catch (err) {
      if (!controller.signal.aborted)
        setError(err instanceof Error ? err.message : "The test failed. Try again.");
    } finally {
      request.current = null;
      setSending(false);
    }
  }

  function submit() {
    if (!canSubmit) return;
    if (selectedChoice && !question.trim() && !image) {
      choose(selectedChoice.label, selectedChoice.value);
      return;
    }
    const text = question.trim();
    const answering = last?.kind === "clarify";
    void run(
      text,
      {
        text,
        product: product || undefined,
        context: answering ? last.context : undefined,
        image: image || undefined,
      },
      answering,
    );
  }
  function choose(label: string, value: string) {
    const choice = value.startsWith("product:") || value.startsWith("guide:");
    void run(
      label,
      choice
        ? { text: "", action: "choose", choice: value, context: last?.context }
        : { text: value, product: product || undefined },
      true,
      true,
    );
  }
  function changeProduct(value: string) {
    const choice = options.find((option) => option.value === "product:" + value);
    if (local && choice) {
      choose(choice.label, choice.value);
      return;
    }
    setProduct(value);
    setError("");
    if (!choice) setHistory([]);
  }
  return (
    <>
      <div className="ua-test-warning">
        <LockKeyhole size={19} />
        <div>
          <strong>
            {local ? "Private test only" : "Admin test · use sanitized examples only"}
          </strong>
          <p>
            {local
              ? "Matching stays in this browser. No external AI is used. Results may include unverified internal drafts."
              : published
                ? "Providers may process your question, attached image, and published guide titles or keywords. Only the embedding provider may also receive short published summaries and fault codes."
                : "Providers may process your question and attached image. Your support site searches current revisions, including internal drafts. No guide content goes to the providers."}
            {!local &&
              " Remove personal details, identifiers and confidential information before sending."}{" "}
            Never use test instructions on real hardware.
          </p>
        </div>
      </div>
      <div className="ua-test-layout">
        <section className="ua-panel ua-pad ua-stack">
          <h2>Test question</h2>
          {unavailable && (
            <div className="ua-info" role="status">
              <strong>AI is disabled for this mode.</strong>{" "}
              {published ? "Enable a provider" : "Enable Chat or Vision"} in{" "}
              <a className="ua-link" href="#models">
                AI settings
              </a>{" "}
              to run this test.
            </div>
          )}
          <form
            className="ua-stack"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <label className="ua-field">
              Robot model
              <select
                disabled={busy || unavailable}
                value={product}
                aria-label="Robot model"
                onChange={(e) => changeProduct(e.target.value)}
              >
                <option value="">Start with a question</option>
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
              {last?.kind === "clarify" ? "Add details" : "Question"}
              <textarea
                autoComplete="off"
                spellCheck={false}
                rows={4}
                maxLength={6000}
                disabled={busy || unavailable}
                placeholder={
                  local ? "Type a question or error code…" : "Enter a sanitized test question…"
                }
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
              />
            </label>
            {!local &&
              !unavailable &&
              (vision ? (
                <div className="ua-test-attachment">
                  {image ? (
                    <div className="ua-actions">
                      <img src={image} alt="Test attachment preview" />
                      <Button disabled={busy} icon={X} variant="quiet" onClick={() => setImage("")}>
                        Remove image
                      </Button>
                    </div>
                  ) : (
                    <label className="ua-btn ua-file">
                      {preparing ? (
                        <LoaderCircle size={16} className="ua-spin" />
                      ) : (
                        <ImagePlus size={16} />
                      )}
                      {preparing ? "Preparing image…" : "Attach test image"}
                      <input
                        type="file"
                        disabled={busy}
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          event.target.value = "";
                          if (file) void attach(file);
                        }}
                      />
                    </label>
                  )}
                  <small>
                    {!textEnabled &&
                      !selectedChoice &&
                      "Only Vision is enabled. Include an image. "}
                    {image
                      ? "The image will be sent when you run the test."
                      : "JPEG, PNG or WebP up to 10 MB."}
                  </small>
                </div>
              ) : (
                <small>
                  Image testing requires{" "}
                  <a className="ua-link" href="#models">
                    Vision in AI settings
                  </a>
                  .
                </small>
              ))}
            <Notice message={error} />
            <Button
              icon={Send}
              type="submit"
              variant="primary"
              busy={sending}
              disabled={!canSubmit}
            >
              {sending
                ? "Running test…"
                : local
                  ? "Run test"
                  : mode === "private" && selectedChoice && !question.trim() && !image
                    ? "Confirm model locally"
                    : "Send AI test"}
            </Button>
          </form>
          <small>
            {local && (
              <>{guides.length} current revisions available. Withdrawn guides are excluded. </>
            )}
            {mode === "private" && "Only the question is rephrased by Chat when enabled. "}
            {published && "Direct matches may skip AI processing. "}
            No customer conversation or issue is created.
          </small>
        </section>
        <section
          className="ua-panel ua-test-chat"
          aria-label="Private chat result"
          aria-busy={sending}
        >
          <div className="ua-panel-head">
            <h2>{published ? "Published reply" : "Simulated reply"}</h2>
            <span className="ua-badge ua-amber">
              <LockKeyhole size={12} />
              Admin only
            </span>
          </div>
          {sending ? (
            <div className="ua-empty" role="status">
              <LoaderCircle className="ua-spin" size={24} />
              Checking the test question…
            </div>
          ) : !last ? (
            <Empty
              icon={MessagesSquare}
              title={unavailable ? "Setup required" : error ? "No reply yet" : "Ready to test"}
            >
              {unavailable
                ? "Configure AI settings or use Local · drafts."
                : "Select a model or ask a question first."}
            </Empty>
          ) : (
            <div className="ua-stack ua-pad" aria-live="polite">
              {history.map(({ input, response, diagnostics, hasImage }, index) => (
                <div className="ua-exchange" key={index}>
                  <p>
                    {hasImage && (
                      <span className="ua-test-image-note">
                        <ImagePlus size={14} />
                        Test image
                      </span>
                    )}
                    {input}
                  </p>
                  {!!diagnostics.length && (
                    <div className="ua-test-diagnostics">
                      <strong>
                        <ListChecks size={15} />
                        Test diagnostics
                      </strong>
                      <ul>
                        {diagnostics.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {(!response.guide || response.message !== response.guide.summary) && (
                    <div>{response.message}</div>
                  )}
                </div>
              ))}
              {!!options.length && (
                <div className="ua-stack">
                  {published && <small>Choose a reply to send the next test turn.</small>}
                  <div className="ua-actions">
                    {options.map((option) => (
                      <Button
                        key={option.value}
                        disabled={busy || !!image || !!question.trim()}
                        onClick={() => choose(option.label, option.value)}
                      >
                        {option.label}
                      </Button>
                    ))}
                  </div>
                </div>
              )}
              {last.kind === "contact" && (
                <p className="ua-info">
                  Simulated handoff{last.reason && " · " + last.reason}. No one was contacted.
                </p>
              )}
              {last.guide && (
                <TestMatch
                  guide={last.guide}
                  product={last.context.product}
                  published={published}
                />
              )}
            </div>
          )}
        </section>
      </div>
    </>
  );
}

function TestMatch({
  guide,
  product,
  published,
}: {
  guide: Guide;
  product?: string;
  published: boolean;
}) {
  const { state } = useAdmin();
  // Always render the exact guide returned by the matcher. The local working copy
  // can be a newer draft, even when it has the same ID as the active release.
  const source = published
    ? undefined
    : state.entries.find(
        (e) => e.id === guide.id && e.version === guide.version && e.status !== "withdrawn",
      );
  const preview: Entry = {
    ...guide,
    source: "",
    sourceName: "",
    section: "",
    status: published ? "published" : source?.status || "draft",
    visibility: published ? "public" : source?.visibility || "internal",
  };
  return (
    <>
      <div className="ua-test-match ua-stack">
        <div className="ua-spread">
          <div className="ua-actions">
            {published ? (
              <span className="ua-badge ua-green">Published</span>
            ) : (
              source && <Status entry={source} />
            )}
            {(published || source) && <Visibility value={preview.visibility} />}
            <small>v{guide.version}</small>
          </div>
          {source && (
            <a className="ua-link ua-back" href={guidePath(source.id)}>
              Edit guide <ArrowRight size={14} />
            </a>
          )}
        </div>
        {source && (
          <strong>
            {source.sourceName || "Unnamed document"} · Section {source.section || "unspecified"}
          </strong>
        )}
        {product && <small>Matched model · {productName(state, product)}</small>}
      </div>
      <Preview entry={preview} />
    </>
  );
}
