import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { NextRequest } from "next/server";
import { splitText } from "../lib/import";

test("team preview requires a current, read-only session for draft chat and images", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "unitree-team-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const key of ["DATABASE_URL", "TEAM_DATABASE_URL", "VERCEL", "APP_ORIGIN", "AI_IMPORT"])
    delete process.env[key];
  const randomSecret = () => randomBytes(24).toString("hex");
  process.env.SUPPORT_MODE = "team";
  process.env.SUPPORT_DATA_DIR = dir;
  process.env.TEAM_PASSWORD = randomSecret();
  process.env.ADMIN_PASSWORD = randomSecret();
  process.env.SESSION_SECRET = randomSecret();
  process.env.MODEL_ALLOWED_HOSTS = "provider.example";
  const outgoing = t.mock.method(globalThis, "fetch", async () => {
    throw new Error("Unexpected provider request");
  });

  const { POST } = await import("../app/api/support/route");
  const { GET } = await import("../app/api/support/media/[id]/route");
  const { putIllustration } = await import("../lib/server/persistence");
  const { loadWorkspace, saveSettings, updateWorkspace } = await import("../lib/server/workspace");
  const root = "https://support.example.com/api/support";
  const post = async (op: string, data: object = {}, cookie = "") => {
    const res = await POST(
      new NextRequest(root, {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({ op, data }),
      }),
    );
    assert.match(res.headers.get("cache-control")!, /no-store/);
    const body = await res.json();
    assert.doesNotMatch(
      JSON.stringify(body),
      /PRIVATE_MARKER|sourceName|sourceUrl|reviewNotes|"source"|"history"|"settings"|"entries"/,
    );
    return { status: res.status, body, cookie: res.headers.get("set-cookie") || "" };
  };
  const media = (id: string, cookie = "") =>
    GET(new NextRequest(root + "/media/" + id, { headers: { cookie } }), {
      params: Promise.resolve({ id }),
    });
  const denied = (res: { status: number }) =>
    assert.ok([401, 403, 404].includes(res.status), "Expected denied access, got " + res.status);

  const [draft] = splitText(
    "# Preview sample label\nProducts: G1\nCode: LAB-351\n1. Read the sample label.",
  );
  draft.source = "PRIVATE_MARKER";
  draft.reviewNotes = ["PRIVATE_MARKER"];
  draft.warning = "Fictional example for review.";
  draft.sourceUrl = "https://drive.google.com/file/d/PRIVATE_MARKER/view";
  const image = Buffer.from("synthetic illustration");
  const id = createHash("sha256").update(image).digest("hex");
  await putIllustration(id, image);
  draft.steps[0].image = "/api/support/media/" + id;
  await updateWorkspace((state) => {
    state.entries = [draft];
    state.live = {};
    // Even a configured provider and administrator must be unreachable in this mode.
    state.settings = saveSettings(state.settings, {
      ...state.settings,
      chat: {
        provider: "custom",
        model: "synthetic",
        url: "https://provider.example/v1",
        key: randomSecret(),
        enabled: true,
      },
    });
  });

  const request = { id: draft.id, product: "g1" };
  const question = { text: "LAB-351", product: "g1" };
  const checkAdminBlocked = async (cookie = "") => {
    denied(await post("login", { password: process.env.ADMIN_PASSWORD }, cookie));
    denied(await post("admin", {}, cookie));
    denied(await post("save", { entry: draft }, cookie));
    denied(await post("publish", { ids: [draft.id] }, cookie));
    denied(await post("testTurn", { mode: "private", turn: question }, cookie));
  };
  await checkAdminBlocked();
  const locked = await post("catalog");
  assert.equal(locked.status, 401);
  assert.equal(locked.body.team, true);
  denied(await post("guide", request));
  denied(await post("turn", question));
  denied(await media(id));
  denied(await post("teamLogin", { password: "wrong" }));

  const login = await post("teamLogin", { password: process.env.TEAM_PASSWORD });
  assert.equal(login.status, 200);
  assert.equal(login.body.team, true);
  assert.match(login.cookie, /HttpOnly/i);
  assert.match(login.cookie, /Secure/i);
  const cookie = login.cookie.split(";")[0];
  await checkAdminBlocked(cookie);
  const catalog = await post("catalog", {}, cookie);
  assert.equal(catalog.body.team, true);
  assert.equal(catalog.body.vision, false);
  assert.equal((await post("guide", request, cookie)).body.guide.id, draft.id);
  assert.equal((await post("turn", question, cookie)).body.guide.id, draft.id);
  const photo = await media(id, cookie);
  assert.equal(photo.status, 200);
  assert.match(photo.headers.get("cache-control")!, /no-store/);
  assert.deepEqual(Buffer.from(await photo.arrayBuffer()), image);
  const unknown = await post("turn", { text: "Where is the calendar?", product: "g1" }, cookie);
  assert.equal(unknown.body.kind, "contact");
  assert.equal(outgoing.mock.callCount(), 0);
  const state = await loadWorkspace();
  assert.deepEqual(state.entries, [draft]);
  assert.deepEqual(state.live, {});
  assert.deepEqual(state.issues, []);

  // Access must disappear even when a previous revision still references the image.
  await updateWorkspace((state) => {
    state.history.push(state.entries[0]);
    state.entries[0] = { ...draft, version: 2, status: "withdrawn" };
  });
  denied(await post("guide", request, cookie));
  denied(await media(id, cookie));
  await updateWorkspace((state) => {
    state.entries[0] = { ...draft, version: 3 };
  });
  assert.equal((await media(id, cookie)).status, 200);

  const logout = await post("teamLogout", {}, cookie);
  assert.equal(logout.status, 200);
  assert.match(logout.cookie, /Max-Age=0/i);
  denied(await post("catalog", {}, cookie));
  denied(await media(id, cookie));
  const fresh = await post("teamLogin", { password: process.env.TEAM_PASSWORD });
  assert.equal(fresh.status, 200);
  const renewed = fresh.cookie.split(";")[0];
  const now = Date.now();
  const time = t.mock.method(Date, "now", () => now + 48 * 3600_000);
  denied(await post("catalog", {}, renewed));
  time.mock.restore();
  process.env.TEAM_PASSWORD = randomSecret();
  denied(await post("catalog", {}, renewed));
});
