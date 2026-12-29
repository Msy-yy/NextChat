import { z } from "zod";
import { SupportError } from "./security";

const id = z
  .string()
  .trim()
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,95}$/, "Invalid identifier.")
  .refine((s) => !Object.hasOwn(Object.prototype, s), "Reserved identifier.");
const short = z.string().trim().min(1).max(120);
const positive = z.number().int().positive();
const cleanUrl = z
  .string()
  .trim()
  .max(500)
  .refine((value) => {
    if (!value) return true;
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password && !value.includes("\\");
    } catch {
      return false;
    }
  }, "Use an HTTPS address without embedded credentials.");

function image(value: string) {
  const [, type, body] =
    /^data:image\/(jpeg|png|webp);base64,([a-zA-Z0-9+/]+={0,2})$/.exec(value) || [];
  if (!type || !body || body.length % 4 !== 0) return false;
  const data = Buffer.from(body.slice(0, 32), "base64");
  if (type === "jpeg") return data.subarray(0, 3).toString("hex") === "ffd8ff";
  if (type === "png") return data.subarray(0, 8).toString("hex") === "89504e470d0a1a0a";
  return data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WEBP";
}

const step = z.object({
  title: z.string().trim().max(180),
  body: z.string().trim().max(8000),
  check: z.string().trim().max(1000).optional(),
  image: z
    .string()
    .max(1_500_000)
    .refine(
      (s) =>
        !s ||
        /^\/guides\/(connect|device|upload|status|app-logs|device-logs)\.svg$/.test(s) ||
        /^\/api\/support\/media\/[0-9a-f]{64}$/.test(s) ||
        image(s),
      "Use a supported step image.",
    )
    .optional(),
});
const entry = z.object({
  id,
  version: z.number().int().nonnegative(),
  title: z.string().trim().max(180),
  products: z.array(id).max(250),
  summary: z.string().trim().max(6000),
  keywords: z.array(short).max(100),
  codes: z.array(short).max(100),
  steps: z.array(step).max(60),
  warning: z.string().trim().max(2000).optional(),
  mode: z.enum(["answer", "steps", "guided"]),
  updatedAt: z.string().max(64),
  source: z.string().max(100_000),
  sourceName: z.string().trim().max(280),
  reviewNotes: z.array(short).max(16).optional(),
  sourceUrl: z
    .string()
    .max(500)
    .regex(/^https:\/\/drive\.google\.com\/file\/d\/[a-zA-Z0-9_-]+\/view(?:#page=\d+)?$/)
    .optional(),
  section: z.string().trim().max(250),
  visibility: z.enum(["internal", "public"]),
  status: z.enum(["draft", "reviewed", "published", "withdrawn"]),
});
const settings = z.object({
  provider: z.enum(["openai", "qwen", "deepseek", "custom"]).optional(),
  url: cleanUrl.refine(
    (s) => !s || !/[?#]/.test(s),
    "Model URLs cannot include query strings or fragments.",
  ),
  model: z.string().trim().max(180),
  key: z.string().trim().max(4096).optional(),
  configured: z.boolean().optional(),
  enabled: z.boolean(),
});
const batch = z.object({
  ids: z.array(id).min(1).max(100),
  versions: z.record(id, positive).optional(),
});

export const body = z.object({
  op: z.string().max(32),
  data: z.record(z.string(), z.unknown()),
});
export const schema = {
  login: z.object({ password: z.string().max(1024) }),
  turn: z
    .object({
      text: z.string().trim().max(6000),
      product: id.optional(),
      image: z
        .string()
        .max(3_800_000)
        .refine(image, "Please upload a JPEG, PNG or WebP image.")
        .optional(),
      context: z
        .object({
          product: id.optional(),
          question: z.string().max(8000).optional(),
          guideId: id.optional(),
          version: positive.optional(),
          step: z.number().int().min(0).max(100).optional(),
          clarification: z.number().int().min(0).max(100).optional(),
        })
        .optional(),
      action: z.enum(["next", "solved", "failed", "help", "contact", "choose"]).optional(),
      choice: z.string().max(250).optional(),
    })
    .refine((v) => !!v.text || !!v.image || !!v.action, "Enter a question or select an option."),
  guide: z.object({ id, product: id.optional() }),
  import: z.object({ entries: z.array(entry).min(1).max(50) }),
  save: z.object({ entry }),
  stageRevisions: z.object({
    entries: z
      .array(
        entry
          .pick({
            id: true,
            version: true,
            title: true,
            summary: true,
            keywords: true,
            codes: true,
            steps: true,
            warning: true,
            mode: true,
          })
          .strict(),
      )
      .min(1)
      .max(100),
  }),
  review: batch,
  publish: batch,
  withdraw: batch,
  rollback: z.object({ id, version: positive }),
  product: z.object({
    product: z.object({
      id,
      name: short,
      series: short,
      aliases: z.array(short).max(35),
      active: z.boolean(),
    }),
  }),
  contacts: z.object({
    contacts: z.object({
      email: z
        .string()
        .trim()
        .max(254)
        .refine((s) => !s || z.email().safeParse(s).success, "Enter a valid support email."),
      ticket: cleanUrl,
      wechat: z
        .string()
        .trim()
        .max(100)
        .regex(/^[a-zA-Z0-9_.@-]*$/, "Enter a WeChat ID."),
      whatsapp: z
        .string()
        .trim()
        .max(40)
        .transform((s) => s.replace(/[()\s-]/g, ""))
        .refine((s) => !s || /^\+?\d{7,15}$/.test(s), "Enter a WhatsApp number with country code."),
    }),
  }),
  testModel: z.object({
    role: z.enum(["chat", "vision", "embedding", "rerank"]),
    setting: settings,
  }),
  testTurn: z.object({ mode: z.enum(["private", "published"]), turn: z.unknown() }),
  models: z.object({
    settings: z.object({
      chat: settings,
      vision: settings,
      embedding: settings,
      rerank: settings,
    }),
  }),
  issue: z.object({
    id,
    status: z.enum(["open", "investigating", "resolved"]),
  }),
};

export function parse<T>(validator: z.ZodType<T>, value: unknown): T {
  const result = validator.safeParse(value);
  if (result.success) return result.data;
  const first = result.error.issues[0];
  // Never echo submitted values, unknown property names, or credentials.
  const path = first.path
    .filter((item) => typeof item === "number" || /^[A-Za-z]{1,20}$/.test(String(item)))
    .join(".");
  throw new SupportError(
    (path ? path + ": " : "") +
      (first.code === "custom" ? first.message : "Check the format and length of this field."),
  );
}
