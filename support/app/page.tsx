"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode, type FormEvent } from "react";
import {
  ArrowUp,
  ArrowUpRight,
  ArrowRight,
  BatteryMedium,
  BookOpen,
  Box,
  Check,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CircleHelp,
  Copy,
  FileUp,
  Headphones,
  ImagePlus,
  LoaderCircle,
  LogOut,
  Mail,
  MessageCircle,
  MessagesSquare,
  Plus,
  Search,
  ShieldCheck,
  Square,
  Ticket,
  Wifi,
  X,
  ZoomIn,
} from "lucide-react";
import { api, TEAM_SIGN_IN_REQUIRED } from "../lib/api";
import { ChatControllerPool } from "../lib/controller";
import type { Catalog, Context, Guide, Product, Reply, Turn } from "../lib/types";
import { compressImage, readScreenshot } from "../lib/image";
import "./support.css";

const prompts = [
  { icon: FileUp, text: "Upload device logs" },
  { icon: Wifi, text: "Fix a connection issue" },
  { icon: BatteryMedium, text: "Check battery status" },
];
type Message = {
  text: string;
  picture?: string;
  reply?: Reply;
  error?: boolean;
};
type Article = { guide: Guide; related: Guide[] };
const errorText = (err: unknown) =>
  err instanceof Error ? err.message : "Unable to connect. Please try again.";

function Modal({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={"sup-modal" + (wide ? " wide" : "")}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      aria-label={title}
    >
      <div className="sup-modal-content">
        <div className="sup-heading">
          <h2>{title}</h2>
          <button className="circle" aria-label="Close" onClick={onClose}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

function ProductPicker({
  products,
  select,
  current,
  close,
}: {
  products: Product[];
  select: (p?: string) => void;
  current?: string;
  close: () => void;
}) {
  const [search, setSearch] = useState("");
  const list = products.filter((p) =>
    [p.series, p.name, ...p.aliases].join(" ").toLowerCase().includes(search.trim().toLowerCase()),
  );
  return (
    <Modal title="Select model" onClose={close}>
      <label className="find-model">
        <Search size={18} />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search models"
          aria-label="Search models"
        />
      </label>
      <div className="model-list">
        {[...new Set(list.map((p) => p.series))].map((series) => (
          <section key={series}>
            <h3>{series}</h3>
            <div className="model-grid">
              {list
                .filter((p) => p.series === series)
                .map((p) => (
                  <button key={p.id} onClick={() => select(p.id)} aria-pressed={p.id === current}>
                    {p.name}
                    {p.id === current ? <Check size={17} /> : <ChevronRight size={16} />}
                  </button>
                ))}
            </div>
          </section>
        ))}
        {!list.length && <p>No matching models. You can still describe your issue.</p>}
      </div>
      <button className="text-link" onClick={() => select()}>
        {current ? "Clear model selection" : "Continue without a model"}
      </button>
    </Modal>
  );
}

function ContactPanel({ catalog, close }: { catalog?: Catalog; close: () => void }) {
  const { email, whatsapp, wechat, ticket } = catalog?.contacts ?? {};
  const [copied, setCopied] = useState(false);
  const channels = [
    { icon: Mail, label: "Email", value: email, href: "mailto:" + email },
    {
      icon: MessageCircle,
      label: "WhatsApp",
      value: whatsapp,
      href: "https://wa.me/" + whatsapp?.replace(/\D/g, ""),
    },
    { icon: MessagesSquare, label: "WeChat", value: wechat },
    {
      icon: Ticket,
      label: "Support ticket",
      value: ticket ? "Open ticket portal" : "",
      href: ticket,
    },
  ];
  return (
    <Modal title="Contact support" onClose={close}>
      <p>
        {channels.some((c) => c.value)
          ? "Choose an available channel. Nothing is sent automatically."
          : "Contact channels are not connected yet."}
      </p>
      <div className="contact-list">
        {channels.map(({ label, value, href, icon: Icon }) => {
          const row = (
            <>
              <span className="icon-tile">
                <Icon size={21} />
              </span>
              <span>
                {label}
                <small>{value || "Not connected"}</small>
              </span>
            </>
          );
          if (!value)
            return (
              <div key={label} aria-disabled="true">
                {row}
              </div>
            );
          if (href)
            return (
              <a key={label} href={href} rel="noopener noreferrer" target="_blank">
                {row}
                <ArrowUpRight size={18} />
              </a>
            );
          return (
            <button
              key={label}
              onClick={async () => {
                await navigator.clipboard.writeText(value);
                setCopied(true);
              }}
            >
              {row}
              {copied ? <Check size={17} /> : <Copy size={17} />}
            </button>
          );
        })}
      </div>
    </Modal>
  );
}

function Warning({ text }: { text?: string }) {
  return text ? (
    <div className="sup-warning">
      <CircleAlert size={17} />
      <span>{text}</span>
    </div>
  ) : null;
}

function DraftNotice() {
  return (
    <div className="draft-notice">
      <CircleAlert size={16} />
      <span>
        <strong>Internal drafts</strong> · For review only. Do not operate hardware.
      </span>
    </div>
  );
}

function GuidePanel({
  article,
  team,
  products,
  onGuide,
  contact,
  close,
  zoom,
}: {
  article: Article;
  team?: boolean;
  products: Product[];
  onGuide: (id: string) => void;
  contact: () => void;
  close: () => void;
  zoom: (src: string) => void;
}) {
  const { guide: g, related } = article;
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus();
    title.current?.closest("aside")?.scrollTo({ top: 0 });
  }, [g.id]);
  return (
    <aside className="guide" aria-label="Full guide">
      <div className="guide-top">
        <span>
          <BookOpen size={18} /> Troubleshooting guide
        </span>
        <button aria-label="Close guide" className="circle" onClick={close}>
          <X size={21} />
        </button>
        {team && <DraftNotice />}
      </div>
      <h2 ref={title} tabIndex={-1}>
        {g.title}
      </h2>
      <div className="scope">
        {g.products.length
          ? products
              .filter((p) => g.products.includes(p.id))
              .map((p) => p.name)
              .join(", ")
          : "All models"}{" "}
        <span>Version {g.version}</span>
      </div>
      <p>{g.summary}</p>
      <Warning text={g.warning} />
      <ol>
        {g.steps.map((s, i) => (
          <li key={i}>
            <h3>{s.title}</h3>
            <p>{s.body}</p>
            {s.image && (
              <button
                className="guide-img"
                onClick={() => zoom(s.image!)}
                aria-label={"Enlarge " + s.title}
              >
                <img src={s.image} alt={s.title} />
                <ZoomIn size={16} />
              </button>
            )}
            {s.check && (
              <div className="sup-check">
                <CircleCheck size={16} />
                {s.check}
              </div>
            )}
          </li>
        ))}
      </ol>
      {!team && (
        <button className="primary" onClick={contact}>
          <Headphones size={17} /> Contact support
        </button>
      )}
      {related.length > 0 && (
        <section className="more-guides">
          <h3>Related guides</h3>
          {related.map((o) => (
            <button key={o.id} onClick={() => onGuide(o.id)}>
              {o.title}
              <ChevronRight size={17} />
            </button>
          ))}
        </section>
      )}
    </aside>
  );
}

function TeamSignIn({ enter }: { enter: (catalog: Catalog) => void }) {
  const field = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !field.current?.value) return;
    setBusy(true);
    setError("");
    try {
      enter(await api("teamLogin", { password: field.current.value }, AbortSignal.timeout(30000)));
    } catch (err) {
      setBusy(false);
      setError(
        err instanceof TypeError || err instanceof DOMException
          ? "Unable to connect. Check your connection and try again."
          : errorText(err),
      );
      field.current?.select();
    }
  }

  return (
    <form className="team-login" method="post" onSubmit={submit}>
      <div className="brand">
        <img src="/unitree.svg" alt="Unitree" />
        <span>Support</span>
      </div>
      <h1>Team sign-in</h1>
      <p>Use your team password to test support chat and review draft guides.</p>
      <label htmlFor="team-password">Team password</label>
      <input
        id="team-password"
        type="password"
        autoComplete="current-password"
        ref={field}
        required
        readOnly={busy}
        maxLength={1024}
        aria-describedby={error ? "login-error" : undefined}
      />
      {error && (
        <p id="login-error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="primary" disabled={busy}>
        {busy ? (
          <>
            Signing in… <LoaderCircle size={17} />
          </>
        ) : (
          <>
            Sign in <ArrowRight size={17} />
          </>
        )}
      </button>
      <DraftNotice />
    </form>
  );
}

type Screen = Catalog | "checking" | "locked" | "offline" | "signingOut" | "retrySignOut";

export default function Support() {
  const [screen, setScreen] = useState<Screen>("checking");
  const channel = useRef<BroadcastChannel | null>(null);
  useEffect(() => {
    const lock = () => setScreen("locked");
    window.addEventListener(TEAM_SIGN_IN_REQUIRED, lock);
    if ("BroadcastChannel" in window) {
      channel.current = new BroadcastChannel("unitree-team-session");
      channel.current.onmessage = lock;
    }
    return () => {
      window.removeEventListener(TEAM_SIGN_IN_REQUIRED, lock);
      channel.current?.close();
      channel.current = null;
    };
  }, []);

  useEffect(() => {
    if (screen !== "checking") return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);
    let active = true;
    api("catalog", {}, controller.signal)
      .then((data) => {
        if (active) setScreen((current) => (current === "checking" ? data : current));
      })
      .catch(() => {
        if (active) setScreen((current) => (current === "checking" ? "offline" : current));
      });
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [screen]);

  async function signOut() {
    // Unmount the whole conversation, including photos and dialogs, before waiting for the server.
    setScreen("signingOut");
    try {
      await api("teamLogout", {}, AbortSignal.timeout(15000));
      channel.current?.postMessage("signed-out");
      setScreen("locked");
    } catch {
      setScreen((current) => (current === "signingOut" ? "retrySignOut" : current));
    }
  }

  if (typeof screen !== "string") return <Chat initial={screen} signOut={signOut} />;
  const retryLogout = screen === "retrySignOut";
  return (
    <main className="sup start support-access">
      {screen === "locked" ? (
        <TeamSignIn enter={setScreen} />
      ) : screen === "offline" || retryLogout ? (
        <div className="connection-error">
          <p role="alert">
            {retryLogout
              ? "Chat cleared. Reconnect to finish signing out before leaving this device."
              : "Unable to load support. Check your connection and try again."}
          </p>
          <button className="primary" onClick={retryLogout ? signOut : () => setScreen("checking")}>
            {retryLogout ? "Retry sign-out" : "Try again"}
          </button>
        </div>
      ) : (
        <div className="working" role="status">
          <LoaderCircle size={18} />
          {screen === "checking" ? "Opening support…" : "Signing out…"}
        </div>
      )}
    </main>
  );
}

function Chat({ initial, signOut }: { initial: Catalog; signOut: () => void }) {
  const [catalog, setCatalog] = useState(initial);
  const [modal, setModal] = useState<"model" | "contact" | "privacy" | "image" | null>(null);
  const [session, setSession] = useState<Message[]>([]);
  const [product, setProduct] = useState<string>();
  const [ctx, setCtx] = useState<Context>({});
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [picture, setPicture] = useState("");
  const [reading, setReading] = useState(false);
  const [imageNote, setImageNote] = useState("");
  const [notice, setNotice] = useState("");
  const [zoomed, setZoomed] = useState("");
  const [article, setArticle] = useState<Article>();
  const [opening, setOpening] = useState(false);
  const [drag, setDrag] = useState(false);
  const photo = useRef<HTMLInputElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const latest = useRef<HTMLDivElement>(null);
  const serial = useRef(0),
    readingId = useRef(0),
    guideId = useRef(0);
  const lastGuideButton = useRef<HTMLElement | null>(null);
  const messages = useRef<HTMLDivElement>(null);
  const isChat = !!(session.length || article || busy);
  const products = catalog?.products ?? [];
  const current = products.find((p) => p.id === product);
  const showModal = (v: typeof modal) => setModal(v);
  const close = () => setModal(null);
  const zoom = (src: string) => {
    setZoomed(src);
    setModal("image");
  };
  const closeGuide = useCallback(() => {
    guideId.current++;
    setArticle(undefined);
    setOpening(false);
    if (location.search.includes("guide=")) history.replaceState({}, "", location.pathname);
    requestAnimationFrame(() =>
      lastGuideButton.current?.isConnected
        ? lastGuideButton.current.focus()
        : field.current?.focus(),
    );
  }, []);
  const openGuide = useCallback(async (id: string, p?: string) => {
    const run = ++guideId.current;
    setOpening(true);
    try {
      const result = await api("guide", { id, product: p });
      if (guideId.current === run) setArticle(result);
    } catch (e) {
      if (guideId.current === run) {
        setArticle(undefined);
        setNotice(errorText(e));
      }
    } finally {
      if (guideId.current === run) setOpening(false);
    }
  }, []);
  useEffect(() => {
    let dead = false;
    async function refresh() {
      try {
        const data = await api("catalog", {});
        if (!dead) {
          setCatalog(data);
          setNotice("");
        }
      } catch {
        if (!dead) setNotice("Unable to load support data. Check your connection and retry.");
      }
    }
    const params = new URLSearchParams(location.search);
    const id = params.get("guide"),
      p = params.get("product") || undefined;
    if (p) setProduct(p);
    if (id) void openGuide(id, p);
    function restore(event: PageTransitionEvent) {
      if (event.persisted) void refresh();
    }
    window.addEventListener("pageshow", restore);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    return () => {
      dead = true;
      serial.current++;
      readingId.current++;
      guideId.current++;
      ChatControllerPool.stopAll();
      window.removeEventListener("pageshow", restore);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [openGuide]);
  useEffect(() => {
    if (!article) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !modal) closeGuide();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [article, modal, closeGuide]);
  useEffect(() => {
    if (field.current) {
      field.current.style.height = "auto";
      field.current.style.height = Math.min(145, field.current.scrollHeight) + "px";
    }
  }, [text, isChat]);
  useEffect(() => {
    if (!messages.current) return;
    const pane = messages.current;
    requestAnimationFrame(() => {
      const pos = latest.current;
      if (!pos) return;
      pane.scrollTo({
        top: Math.min(pane.scrollHeight - pane.clientHeight, pos.offsetTop - 24),
      });
    });
  }, [session, busy]);
  function clearPhoto() {
    readingId.current++;
    setReading(false);
    setPicture("");
    setImageNote("");
    if (photo.current) photo.current.value = "";
  }
  function reset() {
    serial.current++;
    ChatControllerPool.stopAll();
    clearPhoto();
    setBusy(false);
    setText("");
    setSession([]);
    setProduct(undefined);
    setCtx({});
    closeGuide();
    setNotice("");
  }
  async function attach(file?: File) {
    if (!file || busy) return;
    clearPhoto();
    const id = readingId.current;
    setReading(true);
    setNotice("");
    try {
      const url = await compressImage(file);
      if (readingId.current !== id) return;
      setPicture(url);
      if (!catalog?.vision) {
        const result = await readScreenshot(url).catch(() => "");
        if (readingId.current !== id) return;
        if (result) setText((s) => [s, result].filter(Boolean).join(" ").slice(0, 3200));
        setImageNote(
          result
            ? "Check the detected text before sending. Only text will be sent."
            : "No clear text found. Describe the photo to continue. The image stays on this device.",
        );
      } else setImageNote("Your photo will be sent for visual analysis. Hide sensitive details.");
    } catch (e) {
      if (readingId.current === id) setNotice(errorText(e));
    } finally {
      if (readingId.current === id) setReading(false);
    }
  }
  async function send(value: string, action?: Turn["action"], choice?: string, selected = product) {
    if (busy || reading) return;
    const input = value.trim();
    const image = action ? undefined : picture || undefined;
    if (!input && !(image && catalog?.vision)) return;
    const id = String(++serial.current);
    const controller = new AbortController();
    ChatControllerPool.addController("support", id, controller);
    if (!action) {
      setText("");
      clearPhoto();
    }
    setNotice("");
    setBusy(true);
    if (article) closeGuide();
    const message = { text: input, picture: image };
    setSession((items) => [...items, message]);
    try {
      const result = await api(
        "turn",
        {
          text: input,
          action,
          choice,
          context: ctx,
          product: selected,
          image: catalog?.vision ? image : undefined,
        },
        controller.signal,
      );
      if (String(serial.current) !== id) return;
      setCtx(result.context);
      setProduct(result.context.product);
      setSession((items) => [...items, { text: result.message, reply: result }]);
    } catch (e) {
      if (String(serial.current) !== id) return;
      setSession((items) => items.slice(0, -1));
      if (!action) {
        setText(input);
        if (image) setPicture(image);
      }
      if (!controller.signal.aborted) setNotice(errorText(e));
    } finally {
      ChatControllerPool.remove("support", id);
      if (String(serial.current) === id) setBusy(false);
    }
  }
  function select(id?: string) {
    close();
    if (ctx.question && id && ctx.clarification) {
      const label = products.find((p) => p.id === id)?.name || "";
      void send(label, "choose", "product:" + id, id);
    } else if (id !== product) {
      setProduct(id);
      setCtx({ product: id });
      if (article) closeGuide();
      if (session.length) setSession([]);
    }
    field.current?.focus();
  }
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void send(text);
  };
  const composer = (
    <div className="compose-wrap">
      {notice && (
        <div className="sup-notice" role="alert">
          {notice}
          <button onClick={() => setNotice("")} aria-label="Dismiss">
            <X size={16} />
          </button>
        </div>
      )}
      <form
        onSubmit={submit}
        className={"composer" + (drag ? " hovering" : "")}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          void attach(e.dataTransfer.files[0]);
        }}
      >
        {(picture || reading) && (
          <div className="attachment">
            {picture && (
              <button type="button" onClick={() => zoom(picture)}>
                <img src={picture} alt="Attached image" />
              </button>
            )}
            <span role="status">{reading ? "Reading image…" : imageNote}</span>
            <button type="button" aria-label="Remove image" onClick={clearPhoto}>
              <X size={17} />
            </button>
          </div>
        )}
        <textarea
          aria-label="Ask a question"
          placeholder={
            isChat ? "Ask a follow-up question…" : "Describe your issue or enter an error code…"
          }
          rows={1}
          ref={field}
          maxLength={3200}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onPaste={(e) => {
            const file = e.clipboardData.files?.[0];
            if (file) {
              e.preventDefault();
              void attach(file);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void send(text);
            }
          }}
        />
        <div className="tools">
          <input
            hidden
            ref={photo}
            aria-label="Choose an image file"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => void attach(e.target.files?.[0])}
          />
          <button
            type="button"
            className="upload"
            title="Upload a photo or screenshot"
            aria-label="Upload image"
            disabled={busy || reading}
            onClick={() => photo.current?.click()}
          >
            <ImagePlus size={19} />
            <span>Upload image</span>
          </button>
          <span className="sep" />
          <button
            type="button"
            disabled={busy}
            className={"model-trigger" + (current ? " chosen" : "")}
            onClick={() => showModal("model")}
          >
            <Box size={18} />
            <span>{current?.name || "Select model"}</span>
            <ChevronDown size={15} />
          </button>
          {busy ? (
            <button
              type="button"
              key="stop"
              aria-label="Stop"
              className="submit"
              onClick={() => ChatControllerPool.stopAll()}
            >
              <Square size={16} fill="currentColor" />
            </button>
          ) : (
            <button
              type="submit"
              key="go"
              className="submit"
              aria-label="Send question"
              disabled={reading || (!text.trim() && !(picture && catalog?.vision))}
            >
              <ArrowUp size={23} strokeWidth={2.15} />
            </button>
          )}
        </div>
      </form>
    </div>
  );
  const suggestions = (
    <div className="suggestions">
      {(catalog.live || catalog.team
        ? catalog.topics.map((text) => ({ icon: BookOpen, text }))
        : prompts
      ).map(({ icon: Icon, text: t }) => (
        <button key={t} type="button" onClick={() => void send(t)} disabled={reading || busy}>
          <Icon size={16} />
          {t}
        </button>
      ))}
    </div>
  );
  return (
    <main
      className={
        "sup " +
        (isChat ? "chatting" : "start") +
        (article ? " with-guide" : "") +
        (catalog.team ? " team" : "")
      }
    >
      <header className="sup-header">
        <button className="brand" onClick={reset} aria-label="Unitree support home">
          <img alt="Unitree" src="/unitree.svg" />
          <span>Support</span>
        </button>
        <nav>
          {isChat && (
            <button className="new-chat" onClick={reset} aria-label="New chat">
              <Plus size={18} />
              <span>New chat</span>
            </button>
          )}
          <button
            className="contact"
            aria-label="Contact support"
            onClick={() => showModal("contact")}
          >
            <Headphones size={17} />
            <span>Contact support</span>
          </button>
          {catalog.team && (
            <button className="sign-out" onClick={signOut}>
              <LogOut size={16} /> Sign out
            </button>
          )}
        </nav>
      </header>
      {catalog.team && <DraftNotice />}
      {!isChat ? (
        <div className="home-stage">
          <div className="hero">
            <div className="robot">
              <img src="/go2.png" alt="Unitree Go2" />
            </div>
            <h1>How can we help?</h1>
            <p>Ask about your Unitree robot or share a screenshot to get started.</p>
            {composer}
            {suggestions}
          </div>
        </div>
      ) : (
        <div className="support-workspace">
          <div className="chat-pane">
            <div className="chat-scroll" ref={messages} role="log" aria-label="Conversation">
              <div className="thread">
                {!session.length && (
                  <div className="empty-thread">
                    <h2>How can we help?</h2>
                    {suggestions}
                  </div>
                )}
                {session.map((m, i) => {
                  const r = m.reply,
                    active = i === session.length - 1 && !busy,
                    g = r?.guide,
                    idx = r?.context.step ?? 0;
                  if (!r)
                    return (
                      <div className="from-user" key={i}>
                        <div>
                          {m.picture && <img src={m.picture} alt="Uploaded screenshot" />}
                          {m.text}
                        </div>
                      </div>
                    );
                  const step = g?.mode === "guided" ? g.steps[idx] : undefined;
                  return (
                    <div className="from-support" key={i} ref={active ? latest : undefined}>
                      <div className="assistant-label">
                        <span>
                          <img src="/unitree.svg" alt="Unitree" />
                        </span>
                        Support
                      </div>
                      <p>{m.text}</p>
                      {active && r.options && (
                        <div className="replies">
                          {r.options.map((o) => (
                            <button
                              key={o.value}
                              onClick={() => void send(o.label, "choose", o.value)}
                            >
                              {o.label}
                            </button>
                          ))}
                        </div>
                      )}
                      {(r.kind === "contact" ||
                        (g &&
                          /\b(?:support|service team|service center|after-sales)\b/i.test(
                            g.summary + " " + (g.warning || ""),
                          ))) && (
                        <button className="primary" onClick={() => showModal("contact")}>
                          <Headphones size={17} />
                          Contact support
                        </button>
                      )}
                      {r.kind === "solved" && active && (
                        <button className="primary" onClick={reset}>
                          <Plus size={17} />
                          New chat
                        </button>
                      )}
                      {g && (
                        <>
                          <Warning text={g.warning} />
                          {step && (
                            <section className="step-card">
                              <span>
                                Step {idx + 1} of {g.steps.length}
                              </span>
                              <div className="track">
                                {g.steps.map((_, n) => (
                                  <i key={n} className={n <= idx ? "filled" : ""} />
                                ))}
                              </div>
                              <h3>{step.title}</h3>
                              <p>{step.body}</p>
                              {active && step.image && (
                                <button className="guide-img" onClick={() => zoom(step.image!)}>
                                  <img src={step.image} alt={step.title} />
                                  <ZoomIn size={16} />
                                </button>
                              )}
                              {step.check && <b>{step.check}</b>}
                            </section>
                          )}
                          {r.kind === "steps" && (
                            <ol className="quick-steps">
                              {g.steps.map((s, n) => (
                                <li key={n}>{s.body}</li>
                              ))}
                            </ol>
                          )}
                          <button
                            className="guide-link"
                            onClick={(e) => {
                              lastGuideButton.current = e.currentTarget;
                              void openGuide(g.id, r.context.product);
                            }}
                          >
                            <BookOpen size={19} />
                            <span>
                              {g.title}
                              <small>View full guide</small>
                            </span>
                            <ArrowRight size={18} />
                          </button>
                          {active && (
                            <div className="replies">
                              {step && idx + 1 < g.steps.length && (
                                <button
                                  className="primary"
                                  onClick={() => void send("Next step", "next")}
                                >
                                  Next step <ArrowRight size={15} />
                                </button>
                              )}
                              <button onClick={() => void send("Solved", "solved")}>
                                <Check size={16} />
                                Solved
                              </button>
                              {step && (
                                <button onClick={() => void send("I need help", "help")}>
                                  <CircleHelp size={16} />I need help
                                </button>
                              )}
                              <button onClick={() => void send("Still unresolved", "failed")}>
                                Still unresolved
                              </button>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  );
                })}
                {busy && (
                  <div className="working" role="status">
                    <LoaderCircle size={18} />
                    Checking available guides…
                  </div>
                )}
              </div>
            </div>
            {composer}
          </div>
          {article && (
            <GuidePanel
              key={article.guide.id}
              article={article}
              team={catalog.team}
              close={closeGuide}
              products={products}
              contact={() => showModal("contact")}
              onGuide={(id) => void openGuide(id, product)}
              zoom={zoom}
            />
          )}
          {opening && (
            <div className="sup-toast" role="status">
              Opening guide…
            </div>
          )}
        </div>
      )}
      <footer className="sup-footer">
        <span>
          <ShieldCheck size={15} />
          {catalog.team
            ? "Team testing · Read only"
            : catalog.live
              ? "Unitree technical support"
              : "Preview · Sample guides only"}
        </span>
        <div>
          <button onClick={() => setModal("privacy")}>Privacy</button>
          {!catalog.team && (
            <a href="/admin">
              Admin <ArrowUpRight size={13} />
            </a>
          )}
        </div>
      </footer>
      {modal === "model" && (
        <ProductPicker products={products} current={product} select={select} close={close} />
      )}
      {modal === "contact" && <ContactPanel catalog={catalog} close={close} />}
      {modal === "image" && (
        <Modal title="Image preview" wide onClose={close}>
          <img className="zoomed" src={zoomed} alt="Enlarged reference" />
        </Modal>
      )}
      {modal === "privacy" && (
        <Modal title="Privacy and support" onClose={close}>
          {catalog.team && <DraftNotice />}
          {!catalog.live && !catalog.team && (
            <p>
              Use fictional questions and screenshots only. These sample guides are for testing the
              interface, not for operating or repairing hardware.
            </p>
          )}
          <p>
            Chat history stays in this tab until you start a new chat or refresh.{" "}
            {catalog.team
              ? "Test questions do not create customer issues. Sign out when you finish."
              : "Unresolved issues may be logged as redacted summaries for review."}
          </p>
          {catalog?.aiText && (
            <p>
              Approved AI providers may process your question to find a matching published guide.
            </p>
          )}
          <p>
            {catalog?.vision
              ? "Image analysis is enabled. Images may be processed by the configured vision provider."
              : "We read screenshot text on your device. Check the extracted text before sending."}{" "}
            Do not include serial numbers, private contact details or real service records.
          </p>
        </Modal>
      )}
    </main>
  );
}
