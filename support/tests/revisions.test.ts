import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { splitText } from "../lib/import";

test("batch revisions keep the original private and require review before release", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "support-revisions-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const key of ["VERCEL", "DATABASE_URL", "APP_ORIGIN", "AI_IMPORT"]) delete process.env[key];
  process.env.SUPPORT_MODE = "live";
  process.env.SUPPORT_DATA_DIR = dir;
  process.env.ADMIN_PASSWORD = randomBytes(24).toString("hex");
  const { POST } = await import("../app/api/support/route");
  const site = "https://example.test";
  let cookie = "";
  async function request(op: string, data: object, code = 200, signedIn = true) {
    const r = await POST(
      new NextRequest(site + "/api/support", {
        method: "POST",
        body: JSON.stringify({ op, data }),
        headers: { "content-type": "application/json", cookie: signedIn ? cookie : "" },
      }),
    );
    assert.equal(r.status, code, op);
    if (op === "login") cookie = r.headers.get("set-cookie")!.split(";")[0];
    return r.json();
  }
  await request("login", { password: process.env.ADMIN_PASSWORD });
  const [draft] = splitText(
    "# Private procedure\nProducts: G1\n1. INTERNAL-STEP",
    "INTERNAL-SOURCE",
  );
  draft.reviewNotes = ["INTERNAL-NOTE"];
  await request("import", { entries: [draft, { ...draft, id: "other" }] });
  const id = draft.id;
  const candidate = {
    id,
    version: 1,
    title: "Help with the app",
    summary: "Contact support.",
    keywords: ["app"],
    codes: [],
    steps: [],
    mode: "answer",
  };
  const change = { entries: [candidate] };
  await request("stageRevisions", change, 401, false);
  await request("stageRevisions", { entries: [{ ...candidate, products: [] }] }, 400);
  await request(
    "stageRevisions",
    { entries: [candidate, { ...candidate, id: "other", version: 8 }] },
    409,
  );
  assert.equal((await request("admin", {})).history.length, 0);
  const view = await request("stageRevisions", change);
  const entry = view.entries.find((e: { id: string }) => e.id === id);
  assert.equal(entry.version, 2);
  assert.deepEqual(entry.products, ["g1"]);
  assert.equal(entry.status, "draft");
  assert.equal(entry.visibility, "public");
  assert.equal(view.history.length, 1);
  assert.equal(view.history[0].source, undefined);
  const original = { id, version: 1 };
  await request("revision", original, 401, false);
  assert.equal((await request("revision", original)).visibility, "internal");
  await request("revision", { id, version: 3 }, 404);
  await request("guide", { id }, 404, false);
  const release = { ids: [id], versions: { [id]: 2 } };
  await request("publish", release, 400);
  await request("review", release);
  await request("publish", release);
  const result = await request("guide", { id }, 200, false);
  assert.equal(result.guide.title, candidate.title);
  assert.doesNotMatch(JSON.stringify(result), /INTERNAL|source|reviewNotes/);
  await request("rollback", original);
  await request("guide", { id }, 404, false);
});
