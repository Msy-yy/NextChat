"use client";

import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { AlertCircle, Check, LoaderCircle, Search, X, type LucideIcon } from "lucide-react";

export function Button({
  variant = "default",
  busy,
  icon: Icon,
  children,
  className = "",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "default" | "danger" | "quiet";
  busy?: boolean;
  icon?: LucideIcon;
}) {
  return (
    <button
      type="button"
      {...rest}
      className={`ua-btn ua-${variant} ${className}`}
      disabled={busy || rest.disabled}
      aria-busy={busy}
    >
      {busy ? <LoaderCircle className="ua-spin" size={16} /> : Icon && <Icon size={16} />}
      {children}
    </button>
  );
}

export function Header({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children?: ReactNode;
}) {
  return (
    <header className="ua-heading">
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {children && <div className="ua-actions">{children}</div>}
    </header>
  );
}

export function Empty({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="ua-empty">
      <span className="ua-icon">
        <Icon size={20} />
      </span>
      <h3>{title}</h3>
      {children}
    </div>
  );
}

export function SearchBox({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <label className="ua-search">
      <Search size={16} />
      <input
        type="search"
        placeholder={placeholder}
        value={value}
        aria-label={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

export function Notice({ message, success }: { message: string; success?: boolean }) {
  if (!message) return null;
  return (
    <div className={`ua-notice${success ? " ua-success" : ""}`} role={success ? "status" : "alert"}>
      {success ? <Check size={16} /> : <AlertCircle size={16} />}
      <span>{message}</span>
    </div>
  );
}

export function Modal({
  title,
  onClose,
  busy,
  wide,
  children,
}: {
  title: string;
  onClose: () => void;
  busy?: boolean;
  wide?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      dialog.close();
      document.body.style.overflow = before;
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={`ua-modal${wide ? " ua-wide" : ""}`}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className="ua-modal-head">
        <h2>{title}</h2>
        <Button
          icon={X}
          aria-label="Close dialog"
          variant="quiet"
          disabled={busy}
          onClick={onClose}
        />
      </div>
      {children}
    </dialog>
  );
}

const dateFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});
const fullFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

export function dateText(value?: string | number | null, full = false) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isFinite(date.valueOf()) ? (full ? fullFormat : dateFormat).format(date) : "—";
}

export function labelText(value: string) {
  const label = value.replace(/[._-]+/g, " ");
  return label.charAt(0).toUpperCase() + label.slice(1);
}
