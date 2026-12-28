import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { NextRequest } from "next/server";
import { splitText } from "../lib/import";

test("live workspace starts empty and illustration access follows the exact release", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "unitree-private-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const k of ["DATABASE_URL", "VERCEL", "SESSION_SECRET", "APP_ORIGIN", "AI_IMPORT"])
    delete process.env[k];
  process.env.SUPPORT_MODE = "live";
  process.env.SUPPORT_DATA_DIR = dir;
  process.env.ADMIN_PASSWORD = randomBytes(24).toString("hex");
  const { POST } = await import("../app/api/support/route");
  const { GET } = await import("../app/api/support/media/[id]/route");
  const { putIllustration } = await import("../lib/server/persistence");
  const { schema } = await import("../lib/server/validation");
  const root = "https://support.example.com/api/support";
  const adminHeaders = { cookie: "" };
  const call = (op: string, data: object = {}, admin = false) =>
    POST(
      new NextRequest(root, {
        method: "POST",
        body: JSON.stringify({ op, data }),
        headers: { "content-type": "application/json", ...(admin ? adminHeaders : {}) },
      }),
    );
  const catalog = await (await call("catalog")).json();
  assert.equal(catalog.live, true);
  assert.deepEqual(catalog.topics, []);
  assert.equal((await call("guide", { id: "device-logs" })).status, 404);
  const login = await call("login", { password: process.env.ADMIN_PASSWORD });
  assert.equal((await login.json()).entries.length, 0);
  adminHeaders.cookie = login.headers.get("set-cookie")!.split(";")[0];
  const data = Buffer.from("mock JPEG for route isolation");
  const id = createHash("sha256").update(data).digest("hex");
  await putIllustration(id, data);
  const image = "/api/support/media/" + id;
  const get = (admin = false) =>
    GET(new NextRequest(root + "/media/" + id, { headers: admin ? adminHeaders : {} }), {
      params: Promise.resolve({ id }),
    });
  assert.equal((await get(true)).status, 404);
  const [entry] = splitText("# Private release test\nProducts: R1\n1. Read the label", "Mock text");
  entry.steps[0].image = image;
  entry.reviewNotes = ["PRIVATE_CHECK"];
  entry.sourceUrl = "https://drive.google.com/file/d/abc/view#page=9";
  assert.equal(
    schema.save.safeParse({ entry: { ...entry, sourceUrl: "https://untrusted.example/" } }).success,
    false,
  );
  assert.equal((await call("import", { entries: [entry] }, true)).status, 200);
  assert.equal((await get()).status, 404);
  assert.equal((await get(true)).status, 200);
  assert.equal(
    (await call("save", { entry: { ...entry, visibility: "public" } }, true)).status,
    200,
  );
  const batch = { ids: [entry.id] };
  assert.equal((await call("review", batch, true)).status, 200);
  assert.equal((await get()).status, 404);
  assert.equal((await call("publish", batch, true)).status, 200);
  const visible = await get();
  assert.equal(visible.status, 200);
  assert.match(visible.headers.get("Cache-Control")!, /no-store/);
  assert.deepEqual(Buffer.from(await visible.arrayBuffer()), data);
  const article = await (await call("guide", { id: entry.id })).json();
  assert.equal(article.guide.steps[0].image, image);
  assert.doesNotMatch(JSON.stringify(article), /drive.google|sourceUrl|Mock text|PRIVATE_CHECK/);
  assert.equal((await call("withdraw", batch, true)).status, 200);
  assert.equal((await get()).status, 404);
  assert.equal((await get(true)).status, 200);
  assert.equal((await call("logout", {}, true)).status, 200);
  assert.equal((await get(true)).status, 404);
});
