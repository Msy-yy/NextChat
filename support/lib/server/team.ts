import type { NextRequest } from "next/server";
import type { Catalog, Settings } from "../types";
import { relatedGuides, reply } from "../engine";
import { privateSearch } from "../inference";
import { teamMode, teamRevoked } from "./persistence";
import { digest, rate, session, SupportError } from "./security";
import { loadWorkspace, testCorpus } from "./workspace";
import { parse, schema } from "./validation";

const off = { enabled: false, url: "", model: "" };
const localOnly: Settings = { chat: off, vision: off, embedding: off, rerank: off };

export async function teamSession(req: NextRequest) {
  const user = session(req, "team");
  if (!teamMode || !user || (await teamRevoked(digest("team:" + user.id)))) return;
  return user;
}

export async function teamCorpus() {
  if (!teamMode) throw new SupportError("Team review is unavailable.", 404);
  const state = await loadWorkspace();
  return testCorpus({
    ...state,
    entries: state.entries.filter(
      (entry) => entry.visibility === "internal" && entry.status === "draft",
    ),
  });
}

export async function teamCatalog(): Promise<Catalog> {
  const { products, guides } = await teamCorpus();
  const titles = guides.filter((g) => g.steps.length && g.title.length <= 50).map((g) => g.title);
  // Suggest common, non-operational questions from this snapshot only.
  const topics = [/upload .*app logs/i, /bound to another account/i, /AP mode fails/i]
    .map((pattern) => titles.find((title) => pattern.test(title)))
    .filter((title): title is string => !!title);
  return {
    team: true,
    live: true,
    products,
    topics,
    vision: false,
    aiText: false,
    contacts: { email: "", ticket: "", whatsapp: "", wechat: "" },
  };
}

export async function teamOperation(req: NextRequest, op: string, data: unknown, id: string) {
  if (op === "catalog") return teamCatalog();
  if (op === "guide") {
    const { id: guideId, product } = parse(schema.guide, data);
    const { products, guides } = await teamCorpus();
    const guide = guides.find((g) => g.id === guideId);
    if (
      !guide ||
      (product &&
        (!products.some((p) => p.id === product) ||
          (guide.products.length && !guide.products.includes(product))))
    )
      throw new SupportError("Guide unavailable.", 404);
    return { guide, related: relatedGuides(guide, product, guides) };
  }
  if (op === "turn") {
    await rate(req, "team-turn", 45, 60, id);
    const turn = parse(schema.turn, data);
    if (turn.image) throw new SupportError("Read screenshot text on your device before sending.");
    const { products, guides } = await teamCorpus();
    const input = await privateSearch(turn, products, guides, localOnly, []);
    return reply(input, products, guides);
  }
  throw new SupportError("This preview is read-only.", 403);
}
