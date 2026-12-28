import { NextRequest } from "next/server";
import { teamSession, teamCorpus } from "../../../../../lib/server/team";
import { teamMode, getIllustration } from "../../../../../lib/server/persistence";
import { digest, rate, session, SupportError } from "../../../../../lib/server/security";
import { loadWorkspace, released } from "../../../../../lib/server/workspace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const headers = {
  "Cache-Control": "private, no-store, max-age=0",
  "Content-Security-Policy": "default-src 'none'; sandbox",
  "X-Content-Type-Options": "nosniff",
  "Cross-Origin-Resource-Policy": "same-origin",
  "X-Robots-Tag": "noindex, nofollow",
};
const unavailable = () => new Response(null, { status: 404, headers });

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-f0-9]{64}$/.test(id)) return unavailable();
  try {
    await rate(req, "illustrations", 360, 60);
    if (teamMode && !(await teamSession(req))) return unavailable();
    const records = teamMode ? (await teamCorpus()).guides : await regularMedia(req);
    if (
      !records.some((guide) =>
        guide.steps.some((step) => step.image === "/api/support/media/" + id),
      )
    )
      return unavailable();
    const data = await getIllustration(id);
    if (!data) return unavailable();
    return new Response(new Uint8Array(data), {
      headers: { ...headers, "Content-Type": "image/jpeg" },
    });
  } catch (error) {
    return new Response(null, {
      status: error instanceof SupportError ? error.code : 503,
      headers,
    });
  }
}

async function regularMedia(req: NextRequest) {
  const state = await loadWorkspace();
  const admin = session(req, "admin");
  const allowPrivate = admin && !state.revoked[digest(admin.id)];
  return allowPrivate ? [...state.entries, ...state.history] : released(state).guides;
}
