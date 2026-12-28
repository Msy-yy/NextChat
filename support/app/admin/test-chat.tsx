"use client";

import { useMemo, useState } from "react";
import { ArrowRight, LockKeyhole, MessagesSquare, RotateCcw, Send } from "lucide-react";
import { reply } from "../../lib/engine";
import type { Entry, Guide, Reply, Turn } from "../../lib/types";
import { guidePath, productName, useAdmin } from "./context";
import { Preview } from "./editor";
import { Status, Visibility } from "./library";
import { Button, Empty, Header } from "./ui";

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

type Exchange = { input: string; response: Reply };

export function TestChat() {
  const { state } = useAdmin();
  const guides = useMemo(
    () => state.entries.filter((e) => e.status !== "withdrawn").map(simulationGuide),
    [state.entries],
  );
  const [product, setProduct] = useState("");
  const [question, setQuestion] = useState("");
  const [history, setHistory] = useState<Exchange[]>([]);
  const last = history.at(-1)?.response;
  const matched =
    last?.guide &&
    state.entries.find(
      (e) =>
        e.id === last.guide!.id && e.version === last.guide!.version && e.status !== "withdrawn",
    );

  function run(input: string, turn: Turn, continuing = false) {
    const response = reply(turn, state.products, guides);
    setHistory((previous) => [...(continuing ? previous : []), { input, response }]);
    setProduct(response.context.product || "");
    setQuestion("");
  }
  function ask(text: string) {
    const answering = last?.kind === "clarify";
    run(
      text,
      { text, product: product || undefined, context: answering ? last.context : undefined },
      answering,
    );
  }
  function choose(label: string, value: string) {
    const choice = value.startsWith("product:") || value.startsWith("guide:");
    run(
      label,
      choice
        ? { text: "", action: "choose", choice: value, context: last?.context }
        : { text: value, product: product || undefined },
      true,
    );
  }
  function changeProduct(value: string) {
    if (
      value &&
      last?.kind === "clarify" &&
      last.options?.some((item) => item.value === "product:" + value)
    ) {
      choose(productName(state, value), "product:" + value);
      return;
    }
    setProduct(value);
    setHistory([]);
  }
  function reset() {
    setProduct("");
    setQuestion("");
    setHistory([]);
  }
  return (
    <>
      <Header
        title="Test chat"
        subtitle="Check how the built-in matcher handles questions, model names and error codes."
      >
        <Button icon={RotateCcw} onClick={reset}>
          New test
        </Button>
      </Header>
      <div className="ua-test-warning">
        <LockKeyhole size={19} />
        <div>
          <strong>Private test only</strong>
          <p>
            Results may include unverified internal drafts. Never use these instructions on real
            hardware. This test runs in your browser, uses no external AI and publishes nothing.
          </p>
        </div>
      </div>
      <div className="ua-test-layout">
        <section className="ua-panel ua-pad ua-stack">
          <h2>Test question</h2>
          <form
            className="ua-stack"
            onSubmit={(event) => {
              event.preventDefault();
              if (question.trim()) ask(question.trim());
            }}
          >
            <label className="ua-field">
              Robot model
              <select
                value={product}
                aria-label="Robot model"
                onChange={(e) => changeProduct(e.target.value)}
              >
                <option value="">Start with a question</option>
                {state.products
                  .filter((p) => p.active)
                  .map((p) => (
                    <option value={p.id} key={p.id}>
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
                value={question}
                placeholder="Type a question or error code…"
                onChange={(e) => setQuestion(e.target.value)}
              />
            </label>
            <Button icon={Send} type="submit" variant="primary" disabled={!question.trim()}>
              Run test
            </Button>
          </form>
          <small>
            {guides.length} current revisions available. Withdrawn guides are excluded. No customer
            conversation or issue is created.
          </small>
        </section>
        <section className="ua-panel ua-test-chat" aria-label="Private chat result">
          <div className="ua-panel-head">
            <h2>Simulated reply</h2>
            <span className="ua-badge ua-amber">
              <LockKeyhole size={12} />
              Admin only
            </span>
          </div>
          {!last ? (
            <Empty icon={MessagesSquare} title="Ready to test">
              Select a model or ask a question first.
            </Empty>
          ) : (
            <div className="ua-stack ua-pad" aria-live="polite">
              {history.map(({ input, response }, index) => (
                <div className="ua-exchange" key={index}>
                  <p>{input}</p>
                  {!response.guide && <div>{response.message}</div>}
                </div>
              ))}
              {!!last.options?.length && (
                <div className="ua-actions">
                  {last.options.map((option) => (
                    <Button key={option.value} onClick={() => choose(option.label, option.value)}>
                      {option.label}
                    </Button>
                  ))}
                </div>
              )}
              {last.kind === "contact" && (
                <p className="ua-info">Simulated handoff · {last.reason}. No one was contacted.</p>
              )}
              {matched && (
                <>
                  <div className="ua-test-match ua-stack">
                    <div className="ua-spread">
                      <div className="ua-actions">
                        <Status entry={matched} />
                        <Visibility value={matched.visibility} />
                        <small>v{matched.version}</small>
                      </div>
                      <a className="ua-link ua-back" href={guidePath(matched.id)}>
                        Edit guide <ArrowRight size={14} />
                      </a>
                    </div>
                    <strong>
                      {matched.sourceName || "Unnamed document"} · Section{" "}
                      {matched.section || "unspecified"}
                    </strong>
                    {last.context.product && (
                      <small>Matched model · {productName(state, last.context.product)}</small>
                    )}
                  </div>
                  <Preview entry={matched} />
                </>
              )}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
