"use client";

import { createContext, useContext, useEffect } from "react";
import type { AdminState, Requests } from "../../lib/types";

export type Operation = Exclude<
  keyof Requests,
  | "catalog"
  | "guide"
  | "turn"
  | "login"
  | "logout"
  | "testModel"
  | "testTurn"
  | "revision"
  | "teamLogin"
  | "teamLogout"
>;
export type Commit = <K extends Operation>(
  op: K,
  data: Requests[K],
  success?: string,
) => Promise<AdminState | undefined>;

export const AdminContext = createContext<{
  state: AdminState;
  commit: Commit;
  busy: boolean;
  error: string;
  clearError: () => void;
} | null>(null);

export function useAdmin() {
  const value = useContext(AdminContext);
  if (!value) throw new Error("Missing admin context");
  return value;
}

export function useUnsaved(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    function beforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [dirty]);
}

export function guidePath(id: string) {
  return "#guides/" + encodeURIComponent(id);
}

export function splitTags(value: string) {
  return [
    ...new Set(
      value
        .split(/[,\n]/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ];
}

export function productName(state: AdminState, id: string) {
  return state.products.find((p) => p.id === id)?.name || id;
}

export function productText(state: AdminState, ids: string[]) {
  return ids.length ? ids.map((id) => productName(state, id)).join(", ") : "All products";
}

export function liveVersion(state: AdminState, id: string) {
  if (state.live) return state.live[id];
  return state.entries.find(
    (e) => e.id === id && e.status === "published" && e.visibility === "public",
  )?.version;
}
