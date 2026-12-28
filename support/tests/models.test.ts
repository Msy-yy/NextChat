import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";
import { NextRequest } from "next/server";
import { providers } from "../lib/providers";
import type { Entry, ModelSetting, Settings } from "../lib/types";

test("AI integration with synthetic provider responses and an isolated live workspace", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "unitree-models-"));
  const original = global.fetch;
  t.after(() => {
    global.fetch = original;
    rmSync(dir, { recursive: true, force: true });
  });
  for (const k of ["DATABASE_URL", "VERCEL", "APP_ORIGIN", "SESSION_SECRET", "AI_IMPORT"])
    delete process.env[k];
  process.env.SUPPORT_MODE = "live";
  process.env.SUPPORT_DATA_DIR = dir;
  process.env.ADMIN_PASSWORD = randomBytes(24).toString("hex");
  process.env.MODEL_ALLOWED_HOSTS =
    "api.openai.com,api.deepseek.com,dashscope-intl.aliyuncs.com,example.org";
  const { POST } = await import("../app/api/support/route");
  const apiKey = randomBytes(20).toString("hex");
  let cookie = "";
  const origin = "https://support.example.com";
  const post = async (op: string, data: object = {}, admin = false) => {
    const response = await POST(
      new NextRequest(origin + "/api/support", {
        method: "POST",
        body: JSON.stringify({ op, data }),
        headers: {
          origin,
          host: "support.example.com",
          "content-type": "application/json",
          cookie: admin ? cookie : "",
        },
      }),
    );
    if (op === "login") cookie = response.headers.get("set-cookie")?.split(";")[0] || "";
    const body = await response.json();
    assert.ok(!JSON.stringify(body).includes(apiKey));
    return { status: response.status, body };
  };
  const admin = (op: string, data: object = {}) => post(op, data, true);
  const calls: { url: string; body: string }[] = [];
  let fail = "",
    picked = 0;
  const picture =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
  global.fetch = async (url, init) => {
    const body = String(init?.body);
    calls.push({ url: String(url), body });
    assert.equal(new Headers(init?.headers).get("authorization"), "Bearer " + apiKey);
    assert.equal(init?.redirect, "error");
    const request = JSON.parse(body);
    if (fail === "auth") return new Response(apiKey, { status: 401 });
    if (fail === "timeout")
      throw new DOMException("Sensitive upstream error " + apiKey, "TimeoutError");
    if (fail === "refused")
      return Response.json({
        status: "completed",
        output: [
          {
            type: "message",
            content: [{ type: "refusal" }, { type: "output_text", text: '{"index":0}' }],
          },
        ],
      });
    if (fail === "filter")
      return Response.json({
        choices: [
          {
            finish_reason: "content_filter",
            message: { refusal: "blocked", content: '{"index":0}' },
          },
        ],
      });
    if (fail === "malformed") return Response.json({ error: apiKey });
    if (String(url).endsWith("/embeddings")) {
      return Response.json({
        data: request.input
          .map((text: string, index: number) => ({
            index,
            embedding: /beacon|transmitter|flashes/i.test(text) ? [0, 1] : [1, 0],
          }))
          .reverse(),
      });
    }
    if (String(url).endsWith("/rerank"))
      return Response.json({ results: [{ index: 0, relevance_score: 0.97 }] });
    if (String(url).endsWith("/chat/completions"))
      return Response.json({ choices: [{ message: { content: '{"index":0}' } }] });
    if (String(url) !== "https://api.openai.com/v1/responses") throw Error("wrong endpoint");
    assert.equal(request.store, false);
    assert.equal(request.max_tokens, undefined);
    assert.equal(request.temperature, undefined);
    assert.equal(request.text.format.strict, true);
    assert.equal(request.text.format.schema.additionalProperties, false);
    assert.equal(request.reasoning.effort, "none");
    const result =
      request.text.format.name === "support_search"
        ? { query: "beacon indicator transmitter" }
        : request.text.format.name === "support_read"
          ? { text: "G1 FX-776" }
          : { index: picked };
    return Response.json({
      status: "completed",
      output: [
        { type: "reasoning" },
        { type: "message", content: [{ type: "output_text", text: JSON.stringify(result) }] },
      ],
    });
  };
  const login = await admin("login", { password: process.env.ADMIN_PASSWORD });
  const preset = (role: "chat" | "vision" | "embedding"): ModelSetting => ({
    provider: "openai",
    enabled: true,
    key: apiKey,
    model: providers.openai.models[role]!,
    url: providers.openai.url,
  });
  const settings: Settings = {
    ...login.body.settings,
    chat: preset("chat"),
    vision: preset("vision"),
    embedding: preset("embedding"),
  };
  const ping = { role: "chat", setting: settings.chat };
  const turn = { text: "How come it flashes?", product: "g1" };
  await t.test("admin and host checks precede every request; probes are ephemeral", async () => {
    assert.equal((await post("testModel", ping)).status, 401);
    assert.equal((await post("testTurn", { mode: "private", turn })).status, 401);
    for (const url of [
      "http://api.openai.com",
      "https://api.openai.com.invalid/v1",
      "https://example.org/api",
      "https://api.openai.com/v1?key=bad",
    ]) {
      assert.equal(
        (await admin("testModel", { ...ping, setting: { ...ping.setting, url } })).status,
        400,
      );
    }
    assert.equal(calls.length, 0);
    for (const role of ["chat", "vision", "embedding"] as const) {
      const response = await admin("testModel", {
        role,
        setting: { ...settings[role], enabled: false },
      });
      assert.equal(response.status, 200, JSON.stringify(response.body));
      assert.equal(response.body.ok, true);
      assert.ok(Number.isInteger(response.body.latencyMs));
    }
    assert.equal(calls.length, 3);
    assert.ok(calls[1].body.includes("input_image"));
    assert.ok(!calls[1].body.includes(picture));
    assert.equal((await admin("admin")).body.settings.chat.configured, false);
    for (const provider of ["deepseek", "qwen", "custom"] as const) {
      const role = provider === "custom" ? "rerank" : "chat";
      const setting = {
        provider,
        key: apiKey,
        url: providers[provider].url || "https://example.org/api",
        model: providers[provider].models.chat || "custom",
        enabled: false,
      };
      assert.equal((await admin("testModel", { role, setting })).status, 200);
    }
    assert.match(calls[3].body, /thinking/);
    assert.match(calls[4].body, /enable_thinking/);
    assert.match(calls[5].url, /rerank$/);
    fail = "filter";
    assert.equal(
      (
        await admin("testModel", {
          role: "chat",
          setting: { ...settings.chat, provider: "deepseek", url: providers.deepseek.url },
        })
      ).status,
      502,
    );
    for (fail of ["auth", "malformed", "timeout", "refused"]) {
      const res = await admin("testModel", ping);
      assert.equal(res.status, 502);
      assert.ok(!JSON.stringify(res.body).includes("Sensitive upstream"));
    }
    fail = "";
  });
  await t.test(
    "encrypted credentials can be reused only with the same role and provider",
    async () => {
      const saved = (await admin("models", { settings })).body.settings;
      assert.ok(saved.chat.configured && !saved.chat.key);
      for (const file of readdirSync(dir))
        assert.equal(readFileSync(join(dir, file)).includes(apiKey), false);
      assert.equal((await admin("testModel", { role: "chat", setting: saved.chat })).status, 200);
      assert.equal(
        (await admin("testModel", { role: "chat", setting: { ...saved.chat, provider: "custom" } }))
          .status,
        400,
      );
      assert.equal(
        (
          await admin("testModel", {
            role: "chat",
            setting: { ...saved.chat, url: "https://example.org" },
          })
        ).status,
        400,
      );
      assert.equal(
        (await admin("testModel", { role: "chat", setting: { ...saved.chat, configured: false } }))
          .status,
        400,
      );
      assert.ok(!(await post("catalog")).body.allowedHosts);
    },
  );
  const entry: Entry = {
    id: "private",
    version: 0,
    title: "Private beacon transmitter indicator",
    visibility: "internal",
    status: "draft",
    products: ["g1"],
    summary: "HIDDEN-SUMMARY",
    keywords: ["HIDDEN-TAG"],
    codes: ["FX-776"],
    source: "HIDDEN-SOURCE",
    section: "1",
    sourceName: "admin only",
    steps: [],
    mode: "answer",
    updatedAt: "",
  };
  await t.test(
    "private AI sends only the test input; empty public scope bypasses providers",
    async () => {
      calls.length = 0;
      assert.equal((await admin("import", { entries: [entry] })).status, 200);
      const blank = await admin("testTurn", { mode: "published", turn });
      assert.equal(blank.body.reply.kind, "contact");
      assert.equal(calls.length, 0);
      const response = await admin("testTurn", { mode: "private", turn });
      assert.equal(response.body.reply.kind, "clarify");
      assert.match(response.body.reply.message, /Private beacon/);
      assert.equal(calls.length, 1);
      assert.equal(
        (await admin("testTurn", { mode: "private", turn: { text: entry.title, product: "g1" } }))
          .body.reply.guide.id,
        entry.id,
      );
      assert.equal(calls.length, 1);
      const vision = await admin("testTurn", {
        mode: "private",
        turn: { text: "", image: picture },
      });
      assert.equal(vision.body.reply.guide.id, "private");
      assert.equal((await admin("admin")).body.issues.length, 0);
      assert.doesNotMatch(JSON.stringify(calls), /Private beacon|HIDDEN-|admin only/);
      assert.equal((await post("guide", { id: "private" })).status, 404);
    },
  );
  await t.test(
    "full released search, reliable confirmation, no other product or private input",
    async () => {
      calls.length = 0;
      const guides = Array.from({ length: 50 }, (_, i) => ({
        ...entry,
        id: "published-" + i,
        visibility: "public" as const,
        title: i === 0 ? "Beacon indicator" : i === 1 ? "OtherScope" : "Test fixture " + i,
        summary: "Public topic",
        products: [i === 1 ? "h2" : "g1"],
        keywords: [],
        codes: i === 0 ? ["FX-776"] : [],
      }));
      assert.equal((await admin("import", { entries: guides })).status, 200);
      const ids = guides.map((g) => g.id);
      assert.equal((await admin("review", { ids })).status, 200);
      assert.equal((await admin("publish", { ids })).status, 200);
      const question = await post("turn", { text: turn.text });
      assert.equal(question.body.kind, "clarify");
      assert.equal(calls.length, 0);
      const choice = await post("turn", {
        text: "",
        choice: "product:g1",
        action: "choose",
        context: question.body.context,
      });
      assert.match(choice.body.message, /Beacon indicator/);
      const response = await admin("testTurn", { mode: "published", turn });
      assert.equal(response.body.reply.kind, "clarify");
      assert.ok(!response.body.reply.guide);
      assert.ok(response.body.diagnostics.join(" ").includes("49 eligible"));
      assert.doesNotMatch(JSON.stringify(calls), /Private beacon|HIDDEN-|OtherScope/);
      const confirmed = await post("turn", {
        text: response.body.reply.options[0].value,
        product: "g1",
      });
      assert.equal(confirmed.body.guide.id, "published-0");
      assert.equal(confirmed.body.message, "Public topic");
      calls.length = 0;
      for (const text of ["G1 error 123451", "G1 smoking", "G1 FX-887", "G1 human agent"]) {
        assert.equal((await post("turn", { text })).body.kind, "contact");
      }
      assert.equal(calls.length, 0);
      assert.equal(
        (await admin("testTurn", { mode: "private", turn: { text: "I need a human agent" } })).body
          .reply.kind,
        "contact",
      );
      assert.equal(
        (await post("turn", { text: "G1 smoking", image: picture })).body.kind,
        "contact",
      );
      assert.equal(calls.length, 0);
      const seen = await post("turn", { text: "", image: picture });
      assert.equal(seen.body.guide.id, "published-0");
      assert.equal(calls.length, 1);
      picked = 700;
      assert.equal((await post("turn", turn)).body.kind, "contact");
      picked = 0;
      fail = "timeout";
      assert.equal((await post("turn", turn)).body.kind, "contact");
      fail = "";
      assert.equal((await admin("withdraw", { ids: ["published-0"] })).status, 200);
      assert.equal((await post("guide", { id: "published-0" })).status, 404);
      assert.equal((await post("turn", { text: "G1 FX-776" })).body.kind, "contact");
    },
  );
  await admin("logout");
  assert.equal((await admin("testModel", ping)).status, 401);
  assert.equal((await admin("testTurn", { mode: "private", turn })).status, 401);
});
