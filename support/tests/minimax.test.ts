import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { type TestContext } from "node:test";
import { pickTopic, probe, rephrase } from "../lib/server/model-client";
import { SupportError } from "../lib/server/security";
import type { ModelSetting } from "../lib/types";

const chat: ModelSetting = {
  provider: "custom",
  url: "https://mock.invalid/v1",
  enabled: true,
  model: "MiniMax-M3.1-Flash",
  key: randomUUID(),
};

function mockGateway(t: TestContext, next: (attempt: number) => Response) {
  const previous = process.env.MODEL_ALLOWED_HOSTS;
  process.env.MODEL_ALLOWED_HOSTS = "mock.invalid";
  t.after(() => {
    if (previous === undefined) delete process.env.MODEL_ALLOWED_HOSTS;
    else process.env.MODEL_ALLOWED_HOSTS = previous;
  });
  const requests: { url: string; body: string }[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, input: RequestInit) => {
    requests.push({ url: String(url), body: String(input.body) });
    assert.equal(input.redirect, "error");
    assert.equal(new Headers(input.headers).get("authorization"), "Bearer " + chat.key);
    return next(requests.length);
  });
  return requests;
}

function failure(code: string): never {
  throw new TypeError("private gateway details", { cause: { code } });
}
function completion(content: string, finish_reason?: string) {
  return Response.json({
    choices: [{ finish_reason, message: { content, reasoning_content: "private" } }],
  });
}

test("MiniMax reconnects to the same approved URL after a failed handshake or temporary DNS error", async (t) => {
  const requests = mockGateway(t, (n) => {
    if (n === 1) failure("UND_ERR_CONNECT_TIMEOUT");
    if (n === 2) return completion('{"index":0}', "stop");
    if (n === 3) failure("EAI_AGAIN");
    return completion('{"query":"battery level"}');
  });
  assert.equal((await probe("chat", chat)).ok, true);
  assert.deepEqual(await rephrase(chat, "Battery?"), { query: "battery level" });
  assert.equal(requests.length, 4);
  assert.deepEqual(requests[0], requests[1]);
  assert.deepEqual(requests[2], requests[3]);
  for (const req of requests) {
    assert.equal(req.url, chat.url + "/chat/completions");
    const body = JSON.parse(req.body);
    assert.equal(body.model, chat.model);
    assert.equal(body.response_format.type, "json_object");
  }
});

test("One retry maximum, with cancellation, provider isolation and host checks", async (t) => {
  const controller = new AbortController();
  const requests = mockGateway(t, (n) => {
    if (n === 4) controller.abort();
    failure("UND_ERR_CONNECT_TIMEOUT");
  });
  await assert.rejects(probe("chat", chat), /Connection to the provider timed out/);
  assert.equal(requests.length, 2);
  await assert.rejects(
    probe("chat", { ...chat, provider: "openai", model: "test" }),
    /Connection to the provider timed out/,
  );
  assert.equal(requests.length, 3);
  await assert.rejects(rephrase(chat, "Test", controller.signal), /request timed out/);
  await assert.rejects(rephrase(chat, "Test", controller.signal), /request timed out/);
  await assert.rejects(probe("chat", { ...chat, url: "https://other.invalid/v1" }), /not enabled/);
  assert.equal(requests.length, 4);
});

test("Never replay ambiguous failures, HTTP errors or invalid completions, and keep provider details private", async (t) => {
  const cases: [() => Response, RegExp][] = [
    [() => failure("ECONNRESET"), /connection closed/],
    [() => failure("ENOTFOUND"), /resolve/],
    [() => failure("ETIMEDOUT"), /valid response/],
    [() => new Response("private", { status: 401 }), /API key/],
    [() => new Response("private", { status: 429 }), /quota/],
    [() => new Response("private", { status: 503 }), /valid response/],
    [() => new Response("<html>private</html>"), /base URL/],
    [() => completion("private", "length"), /token limit/],
    [() => completion("private", "content_filter"), /filtered/],
    [() => completion("private", "stop"), /required JSON/],
    [() => completion('{"index":"0"}', "stop"), /required JSON/],
    [() => completion('{"index":0,"extra":"private"}', "stop"), /required JSON/],
    [
      () =>
        new Response(
          new ReadableStream({
            start(c) {
              c.error(new TypeError("private", { cause: { code: "UND_ERR_CONNECT_TIMEOUT" } }));
            },
          }),
        ),
      /valid response/,
    ],
  ];
  const requests = mockGateway(t, (n) => cases[n - 1][0]());
  for (const [i, [, expected]] of cases.entries()) {
    await assert.rejects(pickTopic(chat, "Sample", ["Power"]), (error) => {
      assert.ok(error instanceof SupportError);
      assert.equal(error.code, 502);
      assert.match(error.message, expected);
      assert.doesNotMatch(error.message, /private/);
      return true;
    });
    assert.equal(requests.length, i + 1);
  }
});
