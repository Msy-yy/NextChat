import type { Requests, Result } from "./types";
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
  if (!res.ok || !payload)
    throw new Error(payload?.error || "Service unavailable. Please try again.");
  return payload;
}
