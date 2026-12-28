import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { NextRequest } from "next/server";
import type { AdminState, Entry } from "../lib/types";

// Tests use a fresh, isolated workspace. Never connect to an environment DB.
test("support API: access boundaries, review workflow and handoff queue", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "unitree-support-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const key of [
    "SUPPORT_MODE",
    "VERCEL",
    "DATABASE_URL",
    "APP_ORIGIN",
    "SESSION_SECRET",
    "AI_IMPORT",
  ])
    delete process.env[key];
  process.env.SUPPORT_DATA_DIR = dir;
  process.env.ADMIN_PASSWORD = randomBytes(24).toString("hex");
  const { POST } = await import("../app/api/support/route");
  const origin = "https://support.example.com";
  const post = async (op: string, data: object, cookie = "", from = origin) => {
    const req = new NextRequest(origin + "/api/support", {
      method: "POST",
      body: JSON.stringify({ op, data }),
      headers: {
        "content-type": "application/json",
        host: "support.example.com",
        origin: from,
        cookie,
      },
    });
    const res = await POST(req);
    assert.match(res.headers.get("cache-control")!, /no-store/);
    return {
      code: res.status,
      data: await res.json(),
      cookie: res.headers.get("set-cookie")?.split(";")[0] || "",
    };
  };
  const catalog = await post("catalog", {});
  assert.equal(catalog.code, 200);
  assert.doesNotMatch(JSON.stringify(catalog.data), /sourceName|history|settings|audit|SENTINEL/);
  assert.equal((await post("admin", {}, catalog.cookie)).code, 401);
  assert.equal((await post("save", {}, catalog.cookie)).code, 401);
  assert.equal((await post("login", { password: "wrong" })).code, 401);
  const login = await post("login", { password: process.env.ADMIN_PASSWORD });
  assert.equal(login.code, 200);
  const admin = (op: string, data: object = {}) => post(op, data, login.cookie);
  assert.equal((await post("admin", {}, login.cookie, "https://external.example")).code, 403);
  assert.equal((await post("guide", { id: "private-reference" })).code, 404);
  assert.equal((await post("guide", { id: "pending-guide" })).code, 404);
  assert.equal((await post("guide", { id: "demo-104", product: "go2" })).code, 404);
  assert.equal(
    (
      await post("turn", {
        text: "photo",
        image: "https://external.example/image.jpg",
      })
    ).code,
    400,
  );
  const base = (login.data as AdminState).entries.find((e) => e.id === "pending-guide")!;
  const id = "access-test";
  const entry: Entry = {
    ...base,
    id,
    source: "hidden-source-123",
    summary: "Public instructions",
    products: ["g1"],
    codes: ["ACC-911"],
    status: "published",
    visibility: "public",
  };
  const first = await admin("import", {
    entries: [entry, { ...entry, id: "second", visibility: "internal" }],
  });
  assert.equal(first.code, 200);
  assert.equal(first.data.entries.find((e: Entry) => e.id === id).status, "draft");
  const batch = { ids: [id], versions: { [id]: 1 } };
  assert.equal((await admin("publish", batch)).code, 400);
  assert.equal((await admin("review", { ids: [id, "second"] })).code, 200);
  assert.equal((await admin("publish", { ids: [id, "second"] })).code, 400);
  assert.equal((await post("guide", { id })).code, 404);
  assert.equal((await admin("publish", batch)).code, 200);
  const answer = await post("turn", { text: "ACC-911", product: "g1" });
  assert.equal(answer.data.guide.id, id);
  assert.doesNotMatch(
    JSON.stringify(answer.data),
    /sourceName|hidden-source-123|SENTINEL|visibility/,
  );
  assert.equal(
    (
      await admin("save", {
        entry: { ...entry, summary: "Revised instructions" },
      })
    ).code,
    200,
  );
  assert.equal((await admin("save", { entry })).code, 409);
  assert.equal((await admin("review", batch)).code, 409);
  assert.equal((await post("guide", { id })).data.guide.summary, "Public instructions");
  assert.equal((await admin("withdraw", { ids: [id] })).code, 200);
  assert.equal((await post("guide", { id })).code, 404);
  const stale = await post("turn", {
    text: "",
    action: "next",
    context: answer.data.context,
  });
  assert.equal(stale.data.kind, "contact");
  assert.equal(stale.data.guide, undefined);
  const rollback = await admin("rollback", { id, version: 1 });
  assert.equal(rollback.data.entries.find((e: Entry) => e.id === id).version, 3);
  assert.equal((await post("guide", { id })).code, 404);
  assert.equal((await admin("review", { ids: [id] })).code, 200);
  assert.equal((await admin("publish", { ids: [id] })).code, 200);
  assert.equal(
    (
      await admin("save", {
        entry: { ...entry, version: 3, visibility: "internal" },
      })
    ).code,
    200,
  );
  assert.equal((await post("guide", { id })).code, 404);

  const message = {
    text: "G1 clock error 7769911199 alice@example.com SN-A12345",
  };
  for (let i = 0; i < 2; i++) await post("turn", message, catalog.cookie);
  const queue: AdminState = (await admin("admin")).data;
  assert.doesNotMatch(JSON.stringify(queue.issues), /alice|7769911199|SN-A12345/);
  const unmatched = queue.issues.find((i) => i.reason === "No matching guide")!;
  assert.equal(unmatched.count, 1);
  assert.equal((await admin("issue", { id: unmatched.id, status: "resolved" })).code, 200);
  assert.equal(
    (
      await admin("contacts", {
        contacts: { ...queue.contacts, ticket: "http://example.com" },
      })
    ).code,
    400,
  );
  const product = {
    id: "demo-x",
    name: "Demo X",
    active: true,
    series: "Testing",
    aliases: ["robot-x"],
  };
  assert.equal((await admin("product", { product })).code, 200);
  assert.ok(
    (await post("catalog", {})).data.products.some((p: { id: string }) => p.id === product.id),
  );
  const key = randomBytes(24).toString("hex");
  const model = {
    ...queue.settings.chat,
    key,
    url: "https://test.example.com/api",
    model: "mock",
  };
  const stored = await admin("models", {
    settings: { ...queue.settings, chat: model },
  });
  assert.equal(stored.data.settings.chat.configured, true);
  assert.equal(stored.data.settings.chat.key, undefined);
  for (const file of readdirSync(dir))
    assert.equal(readFileSync(join(dir, file)).includes(key), false);
  assert.equal((await admin("logout")).code, 200);
  assert.equal((await admin("admin")).code, 401);
});
