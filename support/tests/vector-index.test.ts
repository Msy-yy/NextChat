import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import type { Entry, Guide, ModelSetting } from "../lib/types";

function sample(n: number): Guide {
  return {
    id: "synthetic-" + n,
    version: 1,
    title: "Synthetic article " + n,
    keywords: ["example phrase"],
    codes: ["ID-" + n],
    summary: "Short excerpt",
    products: ["fixture"],
    mode: "steps",
    steps: [{ title: "Do not index", body: "STEP_SENTINEL", image: "MEDIA_SENTINEL" }],
    updatedAt: "2026-01-01T00:00:00Z",
  };
}

const model: ModelSetting = {
  enabled: true,
  model: "synthetic-model",
  url: "https://embed.example.invalid/v1",
  key: "FAKE_KEY_SENTINEL",
};
const query = "CUSTOMER_QUERY_SENTINEL";

test("guide vectors cover the full release and cache only public document embeddings", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "unitree-vectors-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  delete process.env.DATABASE_URL;
  delete process.env.VERCEL;
  process.env.SUPPORT_DATA_DIR = dir;
  const { rankGuides } = await import("../lib/server/vector-index");
  const corpus = Array.from({ length: 81 }, (_, n) => sample(n));
  const calls: string[][] = [];
  async function embed(values: string[]) {
    calls.push(values);
    return values.map((text) =>
      text === query
        ? [3, 0, 0]
        : text.includes("ID-80")
          ? [11, 0, 0]
          : text.includes("ID-54")
            ? [3, 4, 0]
            : [0, 0, 1],
    );
  }
  function submitted() {
    return calls.flat().filter((text) => text !== query);
  }
  await t.test("finds an item after position 40 and skips nonpublic entries", async () => {
    const internal: Entry = {
      ...sample(81),
      title: "PRIVATE_SENTINEL",
      source: "ORIGINAL_SENTINEL",
      sourceName: "document",
      section: "2",
      visibility: "internal",
      status: "published",
    };
    const hidden: Entry[] = [
      internal,
      { ...internal, visibility: "public", status: "draft" },
      { ...internal, visibility: "public", status: "withdrawn" },
    ];
    const ranked = await rankGuides(query, [...corpus, ...hidden], model, embed);
    assert.equal(ranked.length, corpus.length);
    assert.equal(ranked[0].guide.id, "synthetic-80");
    assert.equal(ranked[1].guide.id, "synthetic-54");
    assert.ok(Math.abs(ranked[1].score - 0.6) < 0.000001);
    assert.equal(submitted().length, corpus.length);
    assert.equal(calls.flat().filter((s) => s === query).length, 1);
    assert.ok(calls.every((batch) => batch.length <= 32));
    assert.doesNotMatch(submitted().join(" "), /SENTINEL/);
    assert.match(submitted().join(" "), /example phrase/);
    assert.match(submitted().join(" "), /Short excerpt/);
    for (const file of readdirSync(dir)) {
      const bytes = readFileSync(join(dir, file)).toString();
      assert.doesNotMatch(
        bytes,
        /SENTINEL|Synthetic article|synthetic-model|embed\.example|Short excerpt/,
      );
    }
  });

  await t.test("reuses disk cache from a fresh process and never persists the query", () => {
    const program = `
      const { rankGuides } = require("./lib/server/vector-index.ts");
      (async () => {
        const rows = await rankGuides(${JSON.stringify(query)}, [${JSON.stringify(sample(80))}],
          ${JSON.stringify(model)}, async (values) => {
            if (values.length!==1 || values[0]!==${JSON.stringify(query)}) throw Error("cache miss");
            return [[1,0,0]];
          });
        if(rows[0].score!==1) throw Error("unexpected rank");
      })().catch(error => { console.error(error); process.exitCode=1 });
    `;
    execFileSync(process.execPath, ["--import", "tsx", "-e", program], { stdio: "pipe" });
  });

  await t.test("invalidates edited versions, content, model, endpoint and dimensions", async () => {
    calls.length = 0;
    await rankGuides(query, corpus, { ...model, key: "rotated" }, embed);
    assert.deepEqual(calls, [[query]]);
    await rankGuides(
      query,
      [
        { ...sample(9), version: 2 },
        { ...sample(70), summary: "Updated details" },
      ],
      model,
      embed,
    );
    assert.equal(submitted().length, 2);
    await rankGuides(query, [sample(9)], { ...model, model: "model-b" }, embed);
    await rankGuides(
      query,
      [sample(9)],
      { ...model, url: "https://different.example.invalid" },
      embed,
    );
    assert.equal(submitted().length, 4);
    const widths: number[] = [];
    await rankGuides(query, [sample(9)], model, async (inputs) => {
      widths.push(inputs.length);
      return inputs.map(() => [1, 0]);
    });
    assert.deepEqual(widths, [1, 1]);
    const fewer = await rankGuides(query, corpus.slice(0, 4), model, embed);
    assert.equal(fewer.length, 4);
    assert.ok(fewer.every(({ guide }) => guide.id !== "synthetic-80"));
  });

  await t.test("coalesces simultaneous cold reads and bounds each input", async () => {
    calls.length = 0;
    const guides = [{ ...sample(110), summary: "台".repeat(3000) }];
    await Promise.all(Array.from({ length: 5 }, () => rankGuides(query, guides, model, embed)));
    assert.equal(submitted().length, 1);
    assert.ok(Buffer.byteLength(submitted()[0]) <= 1024);
    assert.ok(!submitted()[0].includes("\ufffd"));
    calls.length = 0;
    await rankGuides("x".repeat(7000), guides, model, embed);
    assert.equal(calls.length, 1);
    assert.equal(calls[0][0].length, 1024);
  });

  await t.test("invalid vectors fail closed and cannot poison the next lookup", async () => {
    assert.deepEqual(await rankGuides(query, [], model, embed), []);
    assert.deepEqual(await rankGuides(query, corpus, { ...model, enabled: false }, embed), []);
    const guides = [sample(120)];
    for (const invalid of [[], [[0, 0, 0]], [[1, NaN, 0]], [[1, 2]], [[Infinity, 1, 0]]]) {
      await assert.rejects(
        rankGuides(query, guides, model, async (inputs) =>
          inputs[0] === query ? [[1, 0, 0]] : invalid,
        ),
      );
    }
    calls.length = 0;
    await rankGuides(query, guides, model, embed);
    assert.equal(submitted().length, 1);
  });
});
