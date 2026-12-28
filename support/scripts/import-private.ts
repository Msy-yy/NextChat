/**
 * Import a private, preflighted SOP folder from outside the repository.
 * A bundle has drafts.json plus optional media/<sha256>.jpg. Nothing here
 * contacts a model, publishes guides, updates an existing entry or logs text.
 */
import { createHash } from "node:crypto";
import { readFile, realpath } from "node:fs/promises";
import { resolve, join, sep } from "node:path";
import { putIllustration } from "../lib/server/persistence";
import { schema, parse } from "../lib/server/validation";
import { adminView, loadWorkspace, updateWorkspace } from "../lib/server/workspace";
import type { Entry } from "../lib/types";

async function main() {
  const folder = process.argv[2];
  const dry = process.argv.includes("--check");
  if (!folder || folder.startsWith("-"))
    throw Error("Usage: npm run import:private -- /absolute/path/to/bundle [--check]");
  const source = await realpath(resolve(folder));
  const root = await realpath(resolve(".."));
  if (source === root || source.startsWith(root + sep))
    throw Error("Keep the private bundle outside the Git repository.");
  if (
    !dry &&
    (process.env.SUPPORT_MODE !== "live" ||
      (!process.env.DATABASE_URL && !process.env.SUPPORT_DATA_DIR))
  )
    throw Error(
      "Set SUPPORT_MODE=live and a dedicated DATABASE_URL or SUPPORT_DATA_DIR before importing.",
    );
  const raw = JSON.parse(await readFile(join(source, "drafts.json"), "utf8"));
  if (!Array.isArray(raw) || !raw.length) throw Error("Expected a non-empty draft list.");
  const seen = new Set<string>();
  const media = new Set<string>();
  const docs = new Set<string>();
  const drafts: Entry[] = raw.map((item, i) => {
    const { entry } = parse(schema.save, { entry: item });
    if (
      !entry.title ||
      !entry.source ||
      !entry.sourceName ||
      !entry.section ||
      !entry.products.length ||
      entry.visibility !== "internal" ||
      entry.status !== "draft" ||
      seen.has(entry.id)
    ) {
      throw Error("Invalid scope, duplicate ID or non-private record at row " + (i + 1));
    }
    seen.add(entry.id);
    docs.add(entry.sourceName);
    for (const step of entry.steps) {
      if (!step.image) continue;
      const match = step.image.match(/^\/api\/support\/media\/([a-f0-9]{64})$/);
      if (!match) throw Error("Use private media references only.");
      media.add(match[1]);
    }
    return { ...entry, version: 1, updatedAt: new Date().toISOString() };
  });
  async function readMedia(id: string) {
    const bytes = await readFile(join(source, "media", id + ".jpg"));
    if (
      bytes.length > 1500000 ||
      bytes.readUInt16BE(0) !== 0xffd8 ||
      bytes.readUInt16BE(bytes.length - 2) !== 0xffd9 ||
      createHash("sha256").update(bytes).digest("hex") !== id
    )
      throw Error("Missing or invalid illustration.");
    return bytes;
  }
  for (const id of media) await readMedia(id);
  const stats = {
    documents: docs.size,
    entries: drafts.length,
    illustrations: media.size,
    bytes: Buffer.byteLength(JSON.stringify(drafts)),
  };
  if (dry) {
    console.log(JSON.stringify({ check: "ok", ...stats }));
    return;
  }
  const snapshot = await loadWorkspace();
  const known = new Set(snapshot.products.map((p) => p.id));
  if (drafts.some((d) => d.products.some((p) => !known.has(p))))
    throw Error("Unknown product. Add it before importing.");
  // Unreferenced assets remain inaccessible if importing the batch fails.
  for (const id of media) await putIllustration(id, await readMedia(id));
  const added = await updateWorkspace((state) => {
    const prior = new Set(state.entries.map((e) => e.id));
    const fresh = drafts.filter((d) => !prior.has(d.id));
    if (!fresh.length) return 0;
    state.entries.unshift(...fresh);
    const view = adminView(state);
    if (Buffer.byteLength(JSON.stringify({ ...view, issues: [], audit: [] })) > 3400000)
      throw Error("This batch exceeds the admin transport budget.");
    state.audit.unshift({
      action: "Private drafts imported",
      detail: fresh.length + " internal drafts",
      at: new Date().toISOString(),
    });
    state.audit.length = Math.min(500, state.audit.length);
    return fresh.length;
  });
  console.log(JSON.stringify({ ...stats, added, skipped: drafts.length - added }));
}
main().catch((error) => {
  const safe =
    error instanceof Error &&
    /^(Usage:|Set SUPPORT_MODE|Keep the private|Expected a non-empty|Invalid scope|Use private|Missing or invalid|Unknown product|This batch|entry\.)/.test(
      error.message,
    );
  console.error(
    safe
      ? error.message
      : "Import failed. Check bundle format, file permissions and storage settings.",
  );
  process.exitCode = 1;
});
