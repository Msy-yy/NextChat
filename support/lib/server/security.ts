import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import { withinRate } from "./persistence";

export class SupportError extends Error {
  constructor(
    message: string,
    readonly code = 400,
    readonly retry?: number,
  ) {
    super(message);
  }
}

const developmentFallback = randomBytes(32).toString("hex");
const master = scryptSync(
  process.env.SESSION_SECRET || process.env.ADMIN_PASSWORD || developmentFallback,
  "unitree-support:preview:v1",
  32,
);

export function digest(input: string) {
  return createHmac("sha256", master).update(input).digest("base64url");
}

function safeCompare(a: string, b: string) {
  const hash = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(hash(a), hash(b));
}

export function verifyPassword(password: string) {
  if (!process.env.ADMIN_PASSWORD)
    throw new SupportError("Admin access has not been configured.", 503);
  if (!safeCompare(password, process.env.ADMIN_PASSWORD))
    throw new SupportError("Incorrect password.", 401);
}

// A stored credential is bound to a specific provider URL and role. Changing
// either requires deliberate re-entry, never forwarding a secret to a new host.
export function seal(key: string, target: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", master, iv);
  cipher.setAAD(Buffer.from(target));
  const bytes = Buffer.concat([cipher.update(key, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), bytes]).toString("base64");
}

export function reveal(key: string, target: string) {
  try {
    const value = Buffer.from(key, "base64");
    const cipher = createDecipheriv("aes-256-gcm", master, value.subarray(0, 12));
    cipher.setAAD(Buffer.from(target));
    cipher.setAuthTag(value.subarray(12, 28));
    return Buffer.concat([cipher.update(value.subarray(28)), cipher.final()]).toString("utf8");
  } catch {
    throw new SupportError("Model credentials require reconfiguration.", 503);
  }
}

function secure(req: NextRequest) {
  return (
    !!process.env.VERCEL ||
    req.nextUrl.protocol === "https:" ||
    req.headers.get("x-forwarded-proto") === "https" ||
    process.env.APP_ORIGIN?.startsWith("https://") === true
  );
}

export function validateRequest(req: NextRequest) {
  if (req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new SupportError("Expected JSON.", 415);
  }
  const origin = req.headers.get("origin");
  const site = req.headers.get("sec-fetch-site");
  const expected =
    process.env.APP_ORIGIN?.replace(/\/$/, "") ||
    (secure(req) ? "https://" : "http://") + req.headers.get("host");
  if ((origin && expected !== origin) || (site && site !== "same-origin" && site !== "none")) {
    throw new SupportError("This request must come from the support site.", 403);
  }
}

export async function rate(
  req: NextRequest,
  group: string,
  limit: number,
  seconds: number,
  sessionId?: string,
) {
  // Only accept forwarding headers from a trusted edge. Local dev uses one bucket.
  const forwarded = process.env.VERCEL
    ? req.headers.get("x-vercel-forwarded-for") || req.headers.get("x-real-ip")
    : process.env.TRUST_PROXY === "1"
      ? req.headers.get("x-real-ip")
      : undefined;
  const scope = sessionId || forwarded?.split(",")[0]?.trim() || "local";
  const allowed = await withinRate(digest("limit:" + group + ":" + scope), limit, seconds);
  if (!allowed)
    throw new SupportError("Too many requests. Please try again shortly.", 429, seconds);
}

export function verifyTeamPassword(password: string) {
  const secret = process.env.TEAM_PASSWORD;
  if (
    !secret ||
    secret.length < 16 ||
    !process.env.SESSION_SECRET ||
    secret === process.env.ADMIN_PASSWORD
  )
    throw new SupportError("Team sign-in has not been configured.", 503);
  if (!safeCompare(password, secret)) throw new SupportError("Incorrect team password.", 401);
}

type Role = "admin" | "visitor" | "team";
const cookie = (role: Role) => "unitree_" + role;
function sign(role: Role, payload: string) {
  // A password rotation invalidates active administrator sessions even when
  // a stable SESSION_SECRET is used for the model credential store.
  const credential =
    role === "admin"
      ? process.env.ADMIN_PASSWORD
      : role === "team"
        ? process.env.TEAM_PASSWORD
        : "";
  return digest("cookie:" + role + ":" + payload + ":" + credential);
}

export function session(req: NextRequest, role: Role) {
  const value = req.cookies.get(cookie(role))?.value;
  if (!value || (role === "admin" && !process.env.ADMIN_PASSWORD)) return;
  if (role === "team" && (!process.env.TEAM_PASSWORD || !process.env.SESSION_SECRET)) return;
  const [id, born, expires, signature, extra] = value.split(".");
  if (
    !id ||
    !signature ||
    extra !== undefined ||
    !Number.isSafeInteger(+born) ||
    !Number.isSafeInteger(+expires)
  )
    return;
  if (+expires <= Date.now() || !safeCompare(signature, sign(role, [id, born, expires].join("."))))
    return;
  return { id, born: +born };
}

export function newSession() {
  return { id: randomBytes(18).toString("base64url"), born: Date.now() };
}

export function setSession(
  req: NextRequest,
  res: NextResponse,
  role: Role,
  value?: ReturnType<typeof newSession>,
) {
  const now = Date.now();
  const expires = !value
    ? 0
    : role === "admin" || role === "team"
      ? value.born + 8 * 3600_000
      : Math.min(now + 30 * 60_000, value.born + 24 * 3600_000);
  const payload = value && [value.id, value.born, expires].join(".");
  res.cookies.set(cookie(role), payload ? payload + "." + sign(role, payload) : "", {
    httpOnly: true,
    secure: secure(req),
    sameSite: "strict",
    path: "/api/support",
    maxAge: Math.max(0, Math.floor((expires - now) / 1000)),
  });
}

export async function readBody(req: NextRequest, max: number) {
  const tooLarge = () =>
    new SupportError("The request is too large. Reduce the image or import batch size.", 413);
  if (Number(req.headers.get("content-length")) > max) throw tooLarge();
  const reader = req.body?.getReader();
  if (!reader) throw new SupportError("Missing request body.");
  let bytes = 0;
  const chunks: Uint8Array[] = [];
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > max) {
      await reader.cancel();
      throw tooLarge();
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new SupportError("Invalid request body.");
  }
}
