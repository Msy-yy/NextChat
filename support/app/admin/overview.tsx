"use client";

import { useMemo, useState } from "react";
import {
  ArrowUpRight,
  BookCheck,
  BookOpenCheck,
  ChevronRight,
  CircleCheck,
  Clock3,
  FilePenLine,
  History,
  Inbox,
  MessageSquareWarning,
  Plus,
  Upload,
} from "lucide-react";
import type { Issue } from "../../lib/types";
import { guidePath, liveVersion, productName, useAdmin } from "./context";
import { dateText, Empty, Header, labelText, SearchBox } from "./ui";

export function Overview() {
  const { state } = useAdmin();
  const draft = state.entries.filter((e) => e.status === "draft");
  const ready = state.entries.filter((e) => e.status === "reviewed" && e.visibility === "public");
  const live = state.entries.filter((e) => liveVersion(state, e.id));
  const open = state.issues.filter((i) => i.status !== "resolved");
  const metrics = [
    {
      label: "Drafts",
      icon: FilePenLine,
      count: draft.length,
      href: "#guides/filter/draft",
      color: "ua-amber",
    },
    {
      label: "Ready to publish",
      icon: BookCheck,
      count: ready.length,
      href: "#guides/filter/ready",
      color: "ua-blue",
    },
    {
      label: "Live guides",
      icon: BookOpenCheck,
      count: live.length,
      href: "#guides/filter/live",
      color: "ua-green",
    },
    {
      label: "Unresolved issues",
      icon: MessageSquareWarning,
      count: open.length,
      href: "#issues",
      color: "ua-violet",
    },
  ];
  const queue = [...draft, ...ready]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 5);
  const missing = Object.values(state.contacts).filter((v) => !v).length;
  return (
    <>
      <Header
        title="Overview"
        subtitle="Manage the guides and contact options available in the Help Center."
      >
        <a className="ua-btn" href="#guides/new">
          <Plus size={16} />
          New guide
        </a>
        <a className="ua-btn ua-primary" href="#documents/upload">
          <Upload size={16} />
          Import document
        </a>
      </Header>
      <div className="ua-stack">
        <div className="ua-metrics">
          {metrics.map(({ label, icon: Icon, count, href, color }) => (
            <a key={label} className="ua-panel ua-metric" href={href}>
              <div className="ua-spread">
                <span className={`ua-icon ${color}`}>
                  <Icon size={19} />
                </span>
                <ArrowUpRight size={16} />
              </div>
              <strong>{count}</strong>
              <span>{label}</span>
            </a>
          ))}
        </div>
        <div className="ua-dashboard">
          <div className="ua-stack">
            <section className="ua-panel">
              <div className="ua-panel-head">
                <h2>Review queue</h2>
                <a href="#guides" className="ua-link">
                  All guides
                </a>
              </div>
              {queue.map((entry) => (
                <a className="ua-row" key={entry.id} href={guidePath(entry.id)}>
                  <span className="ua-icon">
                    {entry.status === "draft" ? <FilePenLine size={17} /> : <BookCheck size={17} />}
                  </span>
                  <span>
                    <strong>{entry.title || "Untitled guide"}</strong>
                    <small>
                      {entry.sourceName} · {entry.section}
                    </small>
                  </span>
                  <span className={`ua-badge ${entry.status === "draft" ? "ua-amber" : "ua-blue"}`}>
                    {labelText(entry.status)}
                  </span>
                  <ChevronRight size={16} />
                </a>
              ))}
              {!queue.length && (
                <Empty icon={CircleCheck} title="You’re up to date">
                  No guides are waiting for review or publication.
                </Empty>
              )}
            </section>
            <section className="ua-panel">
              <div className="ua-panel-head">
                <h2>Recent activity</h2>
                <a href="#activity" className="ua-link">
                  View log
                </a>
              </div>
              <ActivityList limit={4} />
            </section>
          </div>
          <section className="ua-panel">
            <div className="ua-panel-head">
              <h2>Help Center setup</h2>
            </div>
            {[
              {
                title: "Products",
                href: "#products",
                detail: state.products.filter((p) => p.active).length + " active products",
              },
              {
                title: "Contact channels",
                href: "#contacts",
                detail: missing ? `${missing} unconfigured` : "All four channels configured",
              },
              {
                title: "AI models",
                href: "#models",
                detail:
                  Object.values(state.settings).filter((m) => m.enabled).length + " roles enabled",
              },
            ].map((link) => (
              <a key={link.title} className="ua-row" href={link.href}>
                <span>
                  <strong>{link.title}</strong>
                  <small>{link.detail}</small>
                </span>
                <ChevronRight size={16} />
              </a>
            ))}
          </section>
        </div>
      </div>
    </>
  );
}

function ActivityList({ limit, query = "" }: { limit?: number; query?: string }) {
  const { state } = useAdmin();
  const items = useMemo(
    () =>
      state.audit
        .filter((item) =>
          [labelText(item.action), item.detail]
            .join(" ")
            .toLowerCase()
            .includes(query.trim().toLowerCase()),
        )
        .sort((a, b) => b.at.localeCompare(a.at))
        .slice(0, limit),
    [state.audit, limit, query],
  );
  if (!items.length)
    return <Empty icon={History} title={query ? "No matching events" : "No activity yet"} />;
  return (
    <ol className="ua-log">
      {items.map((item, index) => (
        <li key={item.at + index} className="ua-row">
          <Clock3 size={16} />
          <span>
            <strong>{labelText(item.action)}</strong>
            <small>{item.detail}</small>
          </span>
          <small>{dateText(item.at, true)}</small>
        </li>
      ))}
    </ol>
  );
}

export function Activity() {
  const [query, setQuery] = useState("");
  const { state } = useAdmin();
  return (
    <>
      <Header title="Activity log" subtitle="Track administrative changes and publishing activity.">
        <span className="ua-badge">Storage · {state.storage}</span>
      </Header>
      <section className="ua-panel">
        <div className="ua-toolbar">
          <SearchBox placeholder="Search actions and details" value={query} onChange={setQuery} />
        </div>
        <ActivityList query={query} />
      </section>
    </>
  );
}

export function Issues() {
  const { state, commit, busy } = useAdmin();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("active");
  const shown = state.issues
    .filter((issue) => {
      const matches =
        status === "all" ||
        (status === "active" ? issue.status !== "resolved" : issue.status === status);
      return (
        matches &&
        [issue.summary, issue.reason, issue.product && productName(state, issue.product)]
          .join(" ")
          .toLowerCase()
          .includes(query.trim().toLowerCase())
      );
    })
    .sort((a, b) => b.count - a.count || b.updatedAt.localeCompare(a.updatedAt));

  return (
    <>
      <Header
        title="Unresolved issues"
        subtitle="Track unanswered questions and improve the guides customers need."
      />
      <div className="ua-panel">
        <div className="ua-toolbar">
          <SearchBox
            placeholder="Search questions, reasons or products"
            value={query}
            onChange={setQuery}
          />
          <select
            aria-label="Filter issues"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="active">Unresolved</option>
            <option value="open">Open</option>
            <option value="investigating">Investigating</option>
            <option value="resolved">Resolved</option>
            <option value="all">All issues</option>
          </select>
        </div>
        {!shown.length ? (
          <Empty
            icon={Inbox}
            title={query || status !== "active" ? "No matching issues" : "No unresolved issues"}
          >
            Questions that need more help will appear here.
          </Empty>
        ) : (
          <div className="ua-table ua-issues-list">
            <table>
              <thead>
                <tr>
                  <th>Question</th>
                  <th>Product</th>
                  <th>Reports</th>
                  <th>Last seen</th>
                  <th>Status</th>
                  <th>Guide</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((i) => (
                  <tr key={i.id}>
                    <td>
                      <strong className="ua-title">{i.summary || "No question recorded"}</strong>
                      <small>{labelText(i.reason)}</small>
                    </td>
                    <td>{i.product ? productName(state, i.product) : "Unspecified"}</td>
                    <td>{i.count}</td>
                    <td className="ua-nowrap">{dateText(i.updatedAt)}</td>
                    <td style={{ minWidth: 172 }}>
                      <select
                        aria-label={`Status of ${i.summary}`}
                        value={i.status}
                        disabled={busy}
                        onChange={(e) =>
                          commit(
                            "issue",
                            { id: i.id, status: e.target.value as Issue["status"] },
                            "Issue status updated.",
                          )
                        }
                      >
                        <option value="open">Open</option>
                        <option value="investigating">Investigating</option>
                        <option value="resolved">Resolved</option>
                      </select>
                    </td>
                    <td className="ua-nowrap">
                      {i.guideId && state.entries.some((e) => e.id === i.guideId) ? (
                        <a href={guidePath(i.guideId)} className="ua-link">
                          Edit guide
                        </a>
                      ) : (
                        <a href={`#guides/new/${i.id}`} className="ua-link">
                          Create draft
                        </a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
