import { teamMode, teamRevoked } from "../../../lib/server/persistence";
import { teamCatalog, teamOperation, teamSession } from "../../../lib/server/team";
import { NextRequest, NextResponse } from "next/server";
import { administrativeOperation, loginState, logout } from "../../../lib/server/admin";
import { catalog, customerTurn, getGuide } from "../../../lib/server/customer";
import {
  digest,
  verifyTeamPassword,
  newSession,
  rate,
  readBody,
  session,
  setSession,
  SupportError,
  validateRequest,
  verifyPassword,
} from "../../../lib/server/security";
import { body, parse, schema } from "../../../lib/server/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function json(value: unknown, status = 200) {
  return NextResponse.json(value, {
    status,
    headers: {
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex, nofollow",
      "Referrer-Policy": "no-referrer",
    },
  });
}

export async function POST(req: NextRequest) {
  try {
    validateRequest(req);
    await rate(req, "requests", 300, 60);
    const { op, data } = parse(body, await readBody(req, 4_000_000));
    if (teamMode) {
      if (op === "teamLogin") {
        await rate(req, "team-login", 25, 300);
        verifyTeamPassword(parse(schema.login, data).password);
        const response = json(await teamCatalog());
        setSession(req, response, "team", newSession());
        return response;
      }
      if (op === "teamLogout") {
        const user = session(req, "team");
        if (user) await teamRevoked(digest("team:" + user.id), user.born + 8 * 3600_000);
        const response = json({ ok: true });
        setSession(req, response, "team");
        return response;
      }
      const user = await teamSession(req);
      if (!user) return json({ error: "Team sign-in required.", team: true }, 401);
      return json(await teamOperation(req, op, data, user.id));
    }
    if (op === "login") {
      await rate(req, "login", 10, 300);
      verifyPassword(parse(schema.login, data).password);
      const response = json(await loginState());
      setSession(req, response, "admin", newSession());
      return response;
    }
    if (op === "catalog" || op === "turn" || op === "guide") {
      const visitor = session(req, "visitor") || newSession();
      let response: NextResponse;
      if (op === "turn") {
        await rate(req, "turns", 100, 60);
        await rate(req, "chat", 35, 60, visitor.id);
        const input = parse(schema.turn, data);
        if (input.image) await rate(req, "images", 12, 60);
        response = json(await customerTurn(input, visitor.id));
      } else if (op === "guide") {
        const { id, product } = parse(schema.guide, data);
        response = json(await getGuide(id, product));
      } else response = json(await catalog());
      setSession(req, response, "visitor", visitor);
      return response;
    }

    const admin = session(req, "admin");
    if (op === "logout") {
      if (admin) await logout(admin.id);
      const response = json({ ok: true });
      setSession(req, response, "admin");
      return response;
    }
    if (!admin) throw new SupportError("Please sign in to manage the workspace.", 401);
    if (op === "testModel" || op === "testTurn") await rate(req, "admin-ai", 30, 60, admin.id);
    return json(await administrativeOperation(op, data, admin.id));
  } catch (error) {
    if (error instanceof SupportError) {
      const response = json({ error: error.message }, error.code);
      if (error.retry) response.headers.set("Retry-After", String(error.retry));
      return response;
    }
    // Never expose upstream errors, SQL, model credentials or input in logs.
    console.error("[support]", error instanceof Error ? error.name : "Backend error");
    return json(
      {
        error: "The support service is temporarily unavailable. Please try again.",
      },
      503,
    );
  }
}
