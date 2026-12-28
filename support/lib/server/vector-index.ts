import { createHash } from "node:crypto";
import type { Entry, Guide, ModelSetting } from "../types";
import { readVectors, writeVectors } from "./persistence";

type Embed = (inputs: string[]) => Promise<number[][]>;
type Vectors = Map<string, Float32Array>;
const batchSize = 32;
const maxDimensions = 8192;
const warm = new Map<string, Float32Array>();
const loading = new Map<string, Promise<Vectors>>();
let warmBytes = 0;

// A UTF-8 byte budget bounds even punctuation-heavy input without depending on
// a specific provider's tokenizer. Buffer.write never splits a code point.
function clipped(input: string, limit: number): string {
  const text = input.trim();
  if (Buffer.byteLength(text) <= limit) return text;
  const bytes = Buffer.allocUnsafe(limit);
  const length = bytes.write(text);
  return bytes.toString("utf8", 0, length);
}

function searchable(guide: Guide): boolean {
  const { visibility, status } = guide as Partial<Entry>;
  return (
    (visibility === undefined && status === undefined) ||
    (visibility === "public" && status === "published")
  );
}

function description(guide: Guide): string {
  return [
    clipped(guide.title, 192),
    clipped(guide.codes.join(", "), 128),
    clipped(guide.keywords.join(", "), 288),
    clipped(guide.summary, 400),
  ]
    .filter(Boolean)
    .join("\n");
}

async function normalized(inputs: string[], embed: Embed, width?: number) {
  const rows = await embed(inputs);
  if (!Array.isArray(rows) || rows.length !== inputs.length) throw Error("Missing embeddings");
  return Array.from(rows, (row) => {
    if (
      !Array.isArray(row) ||
      !row.length ||
      row.length > maxDimensions ||
      (width !== undefined && row.length !== width)
    )
      throw Error("Unexpected embedding dimensions");
    let sum = 0;
    for (const value of row) {
      if (!Number.isFinite(value)) throw Error("Non-finite embedding");
      sum += value * value;
    }
    if (!Number.isFinite(sum) || sum <= 0) throw Error("Invalid embedding norm");
    const norm = Math.sqrt(sum);
    return Float32Array.from(row, (n) => n / norm);
  });
}

// Persist normalised float32 vectors in little-endian order. A damaged or
// incompatible cache row is simply recomputed from its approved input.
function unpack(bytes: Buffer | undefined, width: number) {
  if (!bytes || bytes.length !== width * 4) return;
  let norm = 0;
  const vector = new Float32Array(width);
  for (let i = 0; i < width; i++) {
    const value = bytes.readFloatLE(4 * i);
    norm += value * value;
    vector[i] = value;
  }
  return Math.abs(norm - 1) <= 0.0001 ? vector : undefined;
}

function remember(id: string, vector: Float32Array) {
  if (warm.delete(id)) warmBytes -= vector.byteLength;
  warm.set(id, vector);
  warmBytes += vector.byteLength;
  while (warmBytes > 16 * 1024 * 1024 || warm.size > 4096) {
    const oldest = warm.keys().next().value!;
    warmBytes -= warm.get(oldest)!.byteLength;
    warm.delete(oldest);
  }
}

async function loadCold(docs: Map<string, string>, width: number, embed: Embed) {
  const existing = await readVectors([...docs.keys()]);
  const result: Vectors = new Map();
  const missing: string[] = [];
  for (const id of docs.keys()) {
    const vector = unpack(existing.get(id), width);
    if (vector) result.set(id, vector);
    else missing.push(id);
  }
  // Up to two batches in flight. Never hold a database transaction while
  // waiting for the provider, and never fall back to a partially scored corpus.
  for (let offset = 0; offset < missing.length; offset += 2 * batchSize) {
    const window = missing.slice(offset, offset + 2 * batchSize);
    const batches = [window.slice(0, batchSize), window.slice(batchSize)].filter((b) => b.length);
    await Promise.all(
      batches.map(async (ids) => {
        const vectors = await normalized(
          ids.map((id) => docs.get(id)!),
          embed,
          width,
        );
        await writeVectors(
          ids.map((id, index) => {
            const embedding = Buffer.allocUnsafe(width * 4);
            const vector = vectors[index];
            for (let i = 0; i < width; i++) embedding.writeFloatLE(vector[i], i * 4);
            return { id, embedding };
          }),
        );
        ids.forEach((id, index) => result.set(id, vectors[index]));
      }),
    );
  }
  for (const [id, vector] of result) remember(id, vector);
  return result;
}

/** Supply only the current public release after product and version filtering. */
export async function rankGuides(
  query: string,
  guides: Guide[],
  setting: ModelSetting,
  embed: Embed,
): Promise<{ guide: Guide; score: number }[]> {
  const input = clipped(query, 1024);
  const eligible = guides.filter(searchable);
  if (!setting.enabled || !input || !eligible.length) return [];

  // Customer queries are embedded once and never enter either cache.
  const [needle] = await normalized([input], embed);
  const namespace = ["guide-v1", setting.url.replace(/\/+$/, ""), setting.model, needle.length];
  const vectors: Vectors = new Map();
  const pending = new Set<Promise<Vectors>>();
  const cold = new Map<string, string>();
  const records = eligible.map((guide) => {
    const text = description(guide);
    const id = createHash("sha256")
      .update(JSON.stringify([...namespace, guide.id, guide.version, text]))
      .digest("hex");
    const hit = warm.get(id);
    const running = loading.get(id);
    if (hit) {
      remember(id, hit);
      vectors.set(id, hit);
    } else if (running) pending.add(running);
    else cold.set(id, text);
    return { id, guide };
  });

  // Coalesce overlapping cold starts within a process; unique row keys handle
  // concurrent inserts by independent workers.
  if (cold.size) {
    const job = loadCold(cold, needle.length, embed).finally(() => {
      for (const id of cold.keys()) loading.delete(id);
    });
    for (const id of cold.keys()) loading.set(id, job);
    pending.add(job);
  }
  for (const batch of await Promise.all(pending)) {
    for (const [id, vector] of batch) vectors.set(id, vector);
  }

  return records
    .map(({ id, guide }) => {
      const vector = vectors.get(id)!;
      let score = 0;
      for (let i = 0; i < vector.length; i++) score += needle[i] * vector[i];
      return { guide, score: Math.max(-1, Math.min(1, score)) };
    })
    .sort((a, b) => b.score - a.score);
}
