"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  ChevronRight,
  ContactRound,
  Cpu,
  Eye,
  EyeOff,
  Files,
  History,
  LayoutDashboard,
  LoaderCircle,
  LogOut,
  Menu,
  MessageSquareWarning,
  MessagesSquare,
  Package,
  RefreshCw,
  X,
} from "lucide-react";
import { api } from "../../lib/api";
import type { AdminState, Requests } from "../../lib/types";
import { AdminContext, type Operation } from "./context";
import { Button, Notice } from "./ui";
import { Activity, Issues, Overview } from "./overview";
import { Documents, Guides, defaultFilters } from "./library";
import { GuideEditor } from "./editor";
import { TestChat } from "./test-chat";
import { ContactsPage, ModelsPage, ProductsPage } from "./settings";
import "./admin.css";

const pages = {
  overview: { title: "Overview", icon: LayoutDashboard },
  documents: { title: "Documents", icon: Files },
  guides: { title: "Guides", icon: BookOpen },
  test: { title: "Test chat", icon: MessagesSquare },
  products: { title: "Products", icon: Package },
  issues: { title: "Unresolved issues", icon: MessageSquareWarning },
  contacts: { title: "Contact channels", icon: ContactRound },
  models: { title: "AI models", icon: Cpu },
  activity: { title: "Activity log", icon: History },
};
type Page = keyof typeof pages;

function Login({ onLogin }: { onLogin: (state: AdminState) => void }) {
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      onLogin(await api("login", { password }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="ut-admin ua-login">
      <div className="ua-login-content">
        <img src="/unitree.svg" alt="Unitree" width="142" />
        <form className="ua-panel ua-stack" onSubmit={login}>
          <div>
            <h1>Support admin</h1>
            <p className="ua-muted">Sign in to manage the Unitree Help Center.</p>
          </div>
          <input
            type="hidden"
            autoComplete="username"
            name="username"
            value="admin"
            readOnly
            hidden
          />
          <label className="ua-field">
            Admin password
            <span className="ua-password">
              <input
                type={visible ? "text" : "password"}
                autoComplete="current-password"
                required
                value={password}
                name="password"
                onChange={(e) => setPassword(e.target.value)}
              />
              <Button
                variant="quiet"
                icon={visible ? EyeOff : Eye}
                aria-label={visible ? "Hide password" : "Show password"}
                onClick={() => setVisible(!visible)}
              />
            </span>
          </label>
          <Notice message={error} />
          <Button type="submit" busy={busy} variant="primary">
            Sign in
          </Button>
        </form>
        <a className="ua-back" href="/">
          <ArrowLeft size={15} />
          Back to Help Center
        </a>
      </div>
    </main>
  );
}

function routeFromHash() {
  return window.location.hash.slice(1) || "overview";
}

export default function AdminPage() {
  const [state, setState] = useState<AdminState | null>();
  const [route, setRoute] = useState("overview");
  // Keep review filters in memory only. Never put source names or private search terms in a URL.
  const [filters, setFilters] = useState(defaultFilters);
  function readRoute() {
    const value = routeFromHash();
    if (value.startsWith("guides/filter/")) {
      setFilters({ ...defaultFilters, status: value.split("/")[2] || "" });
    }
    setRoute(value);
  }
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const [slug, detail = "", query = ""] = route.split("/");
  const page: Page = Object.hasOwn(pages, slug) ? (slug as Page) : "overview";
  const current = pages[page];

  useEffect(() => {
    const controller = new AbortController();
    api("admin", {}, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setState(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setState(null);
      });
    readRoute();
    function navigate(event: HashChangeEvent) {
      if (
        document.querySelector("[data-unsaved=true]") &&
        !window.confirm("Discard your unsaved changes?")
      ) {
        window.history.replaceState(window.history.state, "", event.oldURL);
        return;
      }
      readRoute();
      setMenu(false);
      setError("");
      window.scrollTo(0, 0);
    }
    window.addEventListener("hashchange", navigate);
    return () => {
      controller.abort();
      window.removeEventListener("hashchange", navigate);
    };
  }, []);

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(""), 3400);
    return () => window.clearTimeout(timer);
  }, [message]);

  useEffect(() => {
    if (!menu) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenu(false);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [menu]);

  async function commit<K extends Operation>(op: K, data: Requests[K], success?: string) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const next = (await api(op, data)) as AdminState;
      setState(next);
      setMessage(success || "");
      return next;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save. Please try again.");
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }

  async function logout() {
    if (busy) return;
    if (
      document.querySelector("[data-unsaved=true]") &&
      !window.confirm("Discard your unsaved changes and sign out?")
    )
      return;
    setBusy(true);
    try {
      await api("logout", {});
      setFilters(defaultFilters);
      setState(null);
      setMessage("");
      setError("");
      setMenu(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign out.");
    } finally {
      setBusy(false);
    }
  }

  if (state === undefined)
    return (
      <div className="ut-admin ua-login">
        <LoaderCircle className="ua-spin" aria-label="Loading admin" />
      </div>
    );
  if (state === null) return <Login onLogin={setState} />;

  const open = state.issues.filter((issue) => issue.status !== "resolved").length;
  const isEditor = page === "guides" && !!detail && detail !== "filter";
  return (
    <AdminContext.Provider value={{ state, commit, busy, error, clearError: () => setError("") }}>
      <div className="ut-admin ua-shell">
        {menu && (
          <button
            className="ua-scrim"
            aria-label="Close navigation"
            onClick={() => setMenu(false)}
          />
        )}
        <aside className={`ua-sidebar${menu ? " ua-open" : ""}`}>
          <div className="ua-brand">
            <a href="#overview" aria-label="Unitree support overview">
              <img src="/unitree.svg" alt="Unitree" width="119" />
              <span>Support admin</span>
            </a>
            <button className="ua-mobile" aria-label="Close menu" onClick={() => setMenu(false)}>
              <X size={20} />
            </button>
          </div>
          <nav aria-label="Admin navigation">
            {(Object.keys(pages) as Page[]).map((key) => {
              const { title, icon: Icon } = pages[key];
              const section =
                key === "overview" ? "Workspace" : key === "contacts" ? "Settings" : "";
              return (
                <div key={key}>
                  {section && <div className="ua-nav-label">{section}</div>}
                  <a
                    href={`#${key}`}
                    aria-current={page === key ? "page" : undefined}
                    onClick={() => setMenu(false)}
                  >
                    <Icon size={18} />
                    {title}
                    {key === "issues" && open > 0 && <span>{open}</span>}
                  </a>
                </div>
              );
            })}
          </nav>
          <button className="ua-logout" disabled={busy} onClick={logout}>
            <LogOut size={17} />
            Sign out
          </button>
        </aside>
        <div className="ua-work">
          <div className="ua-topbar">
            <div className="ua-actions">
              <button
                className="ua-mobile"
                onClick={() => setMenu(true)}
                aria-expanded={menu}
                aria-label="Open menu"
              >
                <Menu size={21} />
              </button>
              <span className="ua-crumb">Support admin</span>
              <ChevronRight className="ua-crumb" size={14} />
              <strong>{current.title}</strong>
            </div>
            <div className="ua-actions">
              {!isEditor && page !== "test" && page !== "models" && page !== "contacts" && (
                <Button
                  icon={RefreshCw}
                  variant="quiet"
                  aria-label="Refresh data"
                  title="Refresh data"
                  disabled={busy}
                  onClick={() => commit("admin", {}, "Data refreshed.")}
                />
              )}
              <a href="/" target="_blank" rel="noreferrer" className="ua-back">
                Help Center <ArrowUpRight size={15} />
              </a>
            </div>
          </div>
          <main className="ua-main" key={route}>
            {error && (
              <div className="ua-page-error">
                <Notice message={error} />
              </div>
            )}
            {page === "overview" && <Overview />}
            {page === "test" && <TestChat />}
            {page === "documents" && (
              <Documents upload={detail === "upload"} filters={filters} setFilters={setFilters} />
            )}
            {page === "guides" &&
              (isEditor ? (
                <GuideEditor id={detail} issueId={query} />
              ) : (
                <Guides filters={filters} setFilters={setFilters} />
              ))}
            {page === "products" && <ProductsPage />}
            {page === "issues" && <Issues />}
            {page === "contacts" && <ContactsPage />}
            {page === "models" && <ModelsPage />}
            {page === "activity" && <Activity />}
          </main>
        </div>
        {message && (
          <div className="ua-toast">
            <Notice message={message} success />
          </div>
        )}
      </div>
    </AdminContext.Provider>
  );
}
