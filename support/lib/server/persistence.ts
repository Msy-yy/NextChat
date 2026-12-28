import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import postgres from "postgres";

/**
 * The preview dataset is deliberately small. One atomic, versioned workspace
 * document means the release pointer, its snapshot and audit commit together.
 * PostgreSQL locks the row across replicas. No network inference in a transaction.
 */
// Team previews use a separately provisioned role with SELECT on the sanitized
// snapshot and write access only to short-lived rate and revocation records.
export const teamMode = process.env.SUPPORT_MODE === "team";
const database = teamMode ? process.env.TEAM_DATABASE_URL : process.env.DATABASE_URL;
const ephemeral = !database && !!process.env.VERCEL;
export const storage = database
  ? "PostgreSQL"
  : ephemeral
    ? "Temporary preview · resets on instance restart"
    : "SQLite · local persistent storage";

const stateTable =
  "CREATE TABLE IF NOT EXISTS unitree_preview (id INTEGER PRIMARY KEY, body TEXT NOT NULL)";
const mediaTable =
  "CREATE TABLE IF NOT EXISTS unitree_media (id TEXT PRIMARY KEY, jpeg TEXT NOT NULL)";
const vectorTable =
  "CREATE TABLE IF NOT EXISTS unitree_vectors (id TEXT PRIMARY KEY, embedding BYTEA NOT NULL)";
const rateTable =
  "CREATE TABLE IF NOT EXISTS unitree_rate (id TEXT PRIMARY KEY, expires BIGINT NOT NULL, hits INTEGER NOT NULL)";
let db: DatabaseSync | undefined;
function local() {
  if (ephemeral && (teamMode || process.env.SUPPORT_MODE === "live")) {
    throw new Error("Configure durable storage for the live environment.");
  }
  if (db) return db;
  const dir = ephemeral
    ? "/tmp/unitree-support"
    : process.env.SUPPORT_DATA_DIR || join(process.cwd(), ".data");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = new DatabaseSync(join(dir, "preview.sqlite"));
  file.exec("PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;");
  file.exec(stateTable);
  file.exec(rateTable);
  file.exec(mediaTable);
  file.exec(vectorTable);
  db = file;
  return file;
}

let pool: ReturnType<typeof postgres> | undefined;
let ready: Promise<unknown> | undefined;
async function remote() {
  const sql = (pool ??= postgres(database!, {
    max: 3,
    idle_timeout: 15,
    connect_timeout: 8,
    prepare: false,
  }));
  if (teamMode) return sql;
  ready ??= sql
    .begin(async (tx) => {
      // Concurrent serverless cold starts can race the first CREATE TABLE.
      await tx`SELECT pg_advisory_xact_lock(884318522)`;
      await tx.unsafe(stateTable);
      await tx.unsafe(rateTable);
      await tx.unsafe(mediaTable);
      await tx.unsafe(vectorTable);
    })
    .catch((error) => {
      ready = undefined;
      throw error;
    });
  await ready;
  return sql;
}

export async function read<T>(seed: () => T): Promise<T> {
  if (database) {
    // Keep the awaited client separate from the tagged template. The production
    // minifier can otherwise drop the parentheses and call the Promise as a tag.
    const sql = await remote();
    const [row] = teamMode
      ? await sql`SELECT body FROM unitree_team.snapshot WHERE id=1`
      : await sql`SELECT body FROM unitree_preview WHERE id=1`;
    return row ? JSON.parse(row.body as string) : seed();
  }
  const row = local().prepare("SELECT body FROM unitree_preview WHERE id=1").get();
  return row ? JSON.parse(row.body as string) : seed();
}

export async function mutate<T, R>(seed: () => T, change: (doc: T) => R): Promise<R> {
  if (database) {
    const sql = await remote();
    if (teamMode) throw new Error("The team snapshot is read-only.");
    const result = await sql.begin(async (tx) => {
      // Serialize first creation as well as edits. Do not insert a second seed.
      await tx`SELECT pg_advisory_xact_lock(884318523)`;
      const [row] = await tx`SELECT body FROM unitree_preview WHERE id=1 FOR UPDATE`;
      const doc: T = row ? JSON.parse(row.body) : seed();
      const value = change(doc);
      await tx`INSERT INTO unitree_preview (id,body) VALUES (1,${JSON.stringify(doc)})
        ON CONFLICT(id) DO UPDATE SET body=EXCLUDED.body`;
      return { value };
    });
    return result.value;
  }
  const file = local();
  file.exec("BEGIN IMMEDIATE");
  try {
    const row = file.prepare("SELECT body FROM unitree_preview WHERE id=1").get();
    const doc: T = row ? JSON.parse(row.body as string) : seed();
    const result = change(doc);
    file
      .prepare("INSERT OR REPLACE INTO unitree_preview (id, body) VALUES(1, ?)")
      .run(JSON.stringify(doc));
    file.exec("COMMIT");
    return result;
  } catch (error) {
    file.exec("ROLLBACK");
    throw error;
  }
}

// Fixed-window counters contain only a keyed digest, expiry and count.
export async function withinRate(id: string, limit: number, seconds: number) {
  const now = Date.now();
  const until = now + 1000 * seconds;
  if (database) {
    const sql = await remote();
    const table = sql(teamMode ? "unitree_team.unitree_rate" : "unitree_rate");
    const [row] = await sql`INSERT INTO ${table} (id, expires, hits) VALUES (${id}, ${until}, 1)
      ON CONFLICT (id) DO UPDATE SET
        hits=CASE WHEN unitree_rate.expires<=${now} THEN 1 ELSE unitree_rate.hits+1 END,
        expires=CASE WHEN unitree_rate.expires<=${now} THEN ${until} ELSE unitree_rate.expires END
      RETURNING hits`;
    if (Number(row.hits) === 1) await sql`DELETE FROM ${table} WHERE expires <= ${now}`;
    return Number(row.hits) <= limit;
  }
  const file = local();
  const row = file
    .prepare(
      `INSERT INTO unitree_rate (id, expires, hits) VALUES (?,?,1)
    ON CONFLICT(id) DO UPDATE SET
      hits=CASE WHEN expires<=? THEN 1 ELSE hits+1 END,
      expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END
    RETURNING hits`,
    )
    .get(id, until, now, now)!;
  if (Number(row.hits) === 1) file.prepare("DELETE FROM unitree_rate WHERE expires <= ?").run(now);
  return Number(row.hits) <= limit;
}

// Store a signed-out session digest until its cookie expires. Rate counter
// cleanup also removes expired revocations. The snapshot stays immutable.
export async function teamRevoked(id: string, revokeUntil?: number) {
  if (!teamMode) return true;
  if (database) {
    const sql = await remote();
    if (revokeUntil) {
      await sql`INSERT INTO unitree_team.unitree_rate (id,expires,hits)
        VALUES (${id},${revokeUntil},0) ON CONFLICT(id) DO NOTHING`;
      return true;
    }
    const [row] = await sql`SELECT id FROM unitree_team.unitree_rate WHERE id=${id}`;
    return !!row;
  }
  if (revokeUntil) {
    local()
      .prepare("INSERT OR IGNORE INTO unitree_rate (id,expires,hits) VALUES (?,?,0)")
      .run(id, revokeUntil);
    return true;
  }
  return !!local().prepare("SELECT id FROM unitree_rate WHERE id=?").get(id);
}

// Store turn-by-turn illustrations outside the workspace snapshot. The importer
// writes immutable JPEGs before making the referencing internal drafts available.
export async function putIllustration(id: string, bytes: Buffer) {
  const jpeg = bytes.toString("base64");
  if (database) {
    const sql = await remote();
    await sql`INSERT INTO unitree_media (id,jpeg) VALUES (${id},${jpeg}) ON CONFLICT(id) DO NOTHING`;
  } else {
    local().prepare("INSERT OR IGNORE INTO unitree_media (id,jpeg) VALUES (?,?)").run(id, jpeg);
  }
}
export async function getIllustration(id: string) {
  let jpeg: unknown;
  if (database) {
    const sql = await remote();
    const [row] = teamMode
      ? await sql`SELECT jpeg FROM unitree_team.media WHERE id=${id}`
      : await sql`SELECT jpeg FROM unitree_media WHERE id=${id}`;
    jpeg = row?.jpeg;
  } else {
    jpeg = local().prepare("SELECT jpeg FROM unitree_media WHERE id=?").get(id)?.jpeg;
  }
  return typeof jpeg === "string" ? Buffer.from(jpeg, "base64") : null;
}

// This cache never stores input text or model configuration. Resolve only the
// fingerprints of currently eligible, public guides, never enumerate old rows.
export async function readVectors(ids: string[]): Promise<Map<string, Buffer>> {
  const result = new Map<string, Buffer>();
  for (let i = 0; i < ids.length; i += 256) {
    const keys = ids.slice(i, i + 256);
    if (database) {
      const sql = await remote();
      const rows = await sql`SELECT id, embedding FROM unitree_vectors WHERE id IN ${sql(keys)}`;
      for (const row of rows) result.set(row.id, row.embedding);
    } else {
      const marks = keys.map(() => "?").join(",");
      const rows = local()
        .prepare(`SELECT id, embedding FROM unitree_vectors WHERE id IN (${marks})`)
        .all(...keys);
      for (const row of rows) result.set(String(row.id), Buffer.from(row.embedding as Uint8Array));
    }
  }
  return result;
}

export async function writeVectors(batch: { id: string; embedding: Buffer }[]) {
  if (!batch.length) return;
  if (database) {
    const sql = await remote();
    // Consistent row order avoids deadlocks on overlapping serverless batches.
    const rows = [...batch].sort((a, b) => a.id.localeCompare(b.id));
    await sql`INSERT INTO unitree_vectors ${sql(rows, "id", "embedding")}
      ON CONFLICT(id) DO UPDATE SET embedding=excluded.embedding`;
  } else {
    const values = batch.map(() => "(?,?)").join(",");
    local()
      .prepare(`INSERT OR REPLACE INTO unitree_vectors (id,embedding) VALUES ${values}`)
      .run(...batch.flatMap((row) => [row.id, row.embedding]));
  }
}
