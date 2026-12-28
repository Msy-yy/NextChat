import type { Requests, Result } from "./types";

export const TEAM_SIGN_IN_REQUIRED = "unitree:team-sign-in-required";

export async function api<K extends keyof Requests>(
  op: K,
  data: Requests[K],
  signal?: AbortSignal,
): Promise<Result<K>> {
  const res = await fetch("/api/support", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ op, data }),
    cache: "no-store",
    signal,
  });
  const payload = await res.json().catch(() => null);
  if (res.status === 401 && payload?.team === true && typeof window !== "undefined") {
    window.dispatchEvent(new Event(TEAM_SIGN_IN_REQUIRED));
  }
  if (!res.ok || !payload)
    throw new Error(payload?.error || "Service unavailable. Please try again.");
  return payload;
}
