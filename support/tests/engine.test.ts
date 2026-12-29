import { test } from "node:test";
import assert from "node:assert/strict";
import { reply, relatedGuides } from "../lib/engine";
import { entries, products } from "../lib/seed";
import type { Entry, Reply, Turn } from "../lib/types";

const ask = (text: string, input: Partial<Turn> = {}) =>
  reply({ text, ...input }, products, entries);

function choose(previous: Reply, label: string) {
  const option = previous.options?.find((x) => x.label === label);
  assert.ok(option, "Expected an option for " + label);
  return ask(label, {
    context: previous.context,
    action: "choose",
    choice: option.value,
  });
}

test("homepage questions preserve the topic through model selection", () => {
  for (const question of ["Upload device logs", "Check battery status", "Fix a connection issue"]) {
    const result = ask(question);
    assert.equal(result.kind, "clarify");
    assert.equal(result.guide, undefined);
    const picked = choose(result, "Go2");
    assert.equal(picked.context.product, "go2");
    if (question.includes("connection")) {
      const wifi = choose(picked, "Wi-Fi");
      assert.equal(wifi.kind, "guided");
      assert.equal(wifi.guide?.id, "network-connection");
    } else {
      assert.equal(picked.kind, "steps");
      assert.equal(picked.guide?.id, question.includes("logs") ? "device-logs" : "battery-status");
    }
  }
});

test("logs require type as well as model, with typed and selectable clarifications", () => {
  const missing = ask("How do I upload logs?");
  const logs = ask("R1", { context: missing.context });
  assert.equal(logs.kind, "clarify");
  assert.deepEqual(logs.options?.map((x) => x.label).sort(), ["App logs", "Device logs"]);
  assert.equal(choose(logs, "App logs").guide?.id, "app-logs");
  const result = ask("Device", { context: logs.context });
  assert.equal(result.guide?.id, "device-logs");
  assert.equal(result.context.product, "r1");
  assert.equal(result.related?.[0]?.id, "app-logs");
  const direct = ask("How can I tell if my R1 device logs uploaded successfully?");
  assert.equal(direct.kind, "answer");
  assert.equal(direct.message, direct.guide?.summary);
  assert.equal(ask("G1 upload device logs using the app").guide?.id, "device-logs");
  assert.equal(ask("H2 phone logs").guide?.id, "app-logs");
});

test("exact codes and longest product aliases cannot leak across models", () => {
  assert.equal(ask("A2 W demo 201").context.product, "a2w");
  assert.equal(ask("A2-W DEMO-201").guide?.id, "demo-201");
  assert.equal(ask("B2-W check battery status").context.product, "b2w");
  assert.equal(ask("G1 demo-104").guide?.id, "demo-104");
  assert.equal(ask("r1 DEMO104").guide?.id, "demo-104");
  for (const question of [
    "R1 DEMO-201",
    "A2 DEMO-104",
    "G1 DEMO-1040",
    "G1 upload device logs error 999",
  ]) {
    assert.equal(ask(question).kind, "contact", question);
  }
});

test("the customer can correct a conflict without carrying over robot-specific steps", () => {
  const conflict = ask("R1 battery level", { product: "g1" });
  assert.equal(conflict.kind, "clarify");
  assert.equal(conflict.guide, undefined);
  const result = choose(conflict, "R1");
  assert.equal(result.context.product, "r1");
  assert.equal(result.guide?.id, "battery-status");
  assert.equal(ask("G1 or R1 connection").kind, "clarify");
  assert.equal(ask("R1 logs", { product: "missing" }).kind, "contact");
});

test("guided confirmations advance only within the current published revision", () => {
  const first = ask("My Go2 will not connect to the app");
  assert.equal(first.context.step, 0);
  assert.equal(first.kind, "guided");
  const next = ask("Next", { context: first.context, action: "next" });
  assert.equal(next.context.step, 1);
  const stuck = ask("Help", { context: next.context, action: "help" });
  assert.equal(stuck.context.step, 1);
  assert.equal(ask("Help", { context: stuck.context, action: "help" }).kind, "contact");
  assert.equal(ask("Solved", { context: next.context, action: "solved" }).kind, "solved");
  assert.equal(
    ask("Still not working", { context: next.context, action: "failed" }).kind,
    "contact",
  );
  const last = ask("yes", { context: next.context });
  assert.equal(last.context.step, 2);
  assert.equal(ask("Next", { context: last.context }).kind, "contact");
  for (const context of [
    { ...next.context, version: 999 },
    { ...next.context, step: 999 },
    { ...next.context, guideId: "private-reference" },
  ]) {
    assert.equal(ask("Next", { context }).kind, "contact");
  }
  const turn: Turn = { text: "Next", context: next.context, action: "next" };
  assert.equal(
    reply(
      turn,
      products,
      entries.filter((g) => g.id !== next.guide?.id),
    ).kind,
    "contact",
  );
  assert.equal(ask("Next", { context: next.context, product: "r1" }).kind, "contact");
});

test("risk, unsupported actions and human requests take priority over keyword overlap", () => {
  const example = ask("G1 battery status");
  for (const text of [
    "battery overheating",
    "I want a human agent",
    "battery is smoking",
    "R1 unexpected movement",
    "how do I disassemble my device?",
  ]) {
    const result = ask(text, { context: example.context, action: "next" });
    assert.equal(result.kind, "contact", text);
    assert.equal(result.guide, undefined);
  }
  for (const text of [
    "G1 warranty costs",
    "R1 battery won’t charge",
    "R1 firmware upgrade",
    "G1 how do I replace the battery?",
    "app",
    "send me an invoice",
  ]) {
    assert.equal(ask(text).kind, "contact", text);
  }
});

test("private, draft and withdrawn entries are absent even if raw records reach the matcher", () => {
  for (const text of ["STAFF-900", "DRAFT-901", "G1 staff-only reference", "R1 report preview"]) {
    assert.equal(ask(text).kind, "contact", text);
  }
  const result = ask("R1 upload device logs");
  assert.doesNotMatch(
    JSON.stringify(result),
    /sourceName|source"|visibility|SENTINEL|Demo support handbook/,
  );
  const hidden: Entry = {
    ...entries[0],
    id: "revoked",
    status: "withdrawn",
    codes: ["REV-90"],
  };
  const guides = [hidden, { ...entries[0], id: "staff", visibility: "internal" as const }];
  assert.equal(reply({ text: "G1 REV-90" }, products, guides).kind, "contact");
  assert.deepEqual(relatedGuides(entries[0], "g1", guides), []);
});

test("new product and guide come entirely from catalog metadata", () => {
  const fresh = {
    id: "x9",
    name: "X9",
    series: "Test",
    active: true,
    aliases: ["Nimbus"],
  };
  const guide: Entry = {
    ...entries[0],
    id: "new-guide",
    mode: "answer",
    title: "Show flight history",
    products: ["x9"],
    codes: ["N-77"],
    keywords: ["trip counter", "odometer"],
    summary: "Sample preview.",
  };
  const catalog = [...products, fresh];
  const guides = [...entries, guide];
  for (const text of [
    "Nimbus trip counter",
    "x9 N-77",
    "show flight history on X9",
    "X9 odometer",
  ]) {
    const result = reply({ text }, catalog, guides);
    assert.equal(result.guide?.id, "new-guide", text);
    assert.equal(result.message, guide.summary);
  }
  assert.equal(reply({ text: "X9 battery status" }, catalog, guides).kind, "contact");
  assert.equal(reply({ text: "R1 trip counter" }, catalog, guides).kind, "contact");
  assert.equal(ask("How do I find my model?").guide?.id, "model-info");
});

test("server suggestions require a confirmed model, an eligible public guide and a separate user choice", () => {
  const turn = {
    text: "G1 unfamiliar issue error 555",
    suggestedGuide: "app-connection",
  };
  const hint = reply(turn, products, entries);
  assert.equal(hint.kind, "clarify");
  assert.equal(hint.guide, undefined);
  assert.equal(hint.context.question, undefined);
  assert.equal(hint.options?.[0].value, "Check the app connection");
  const confirmed = choose(hint, "Check the app connection");
  assert.equal(confirmed.guide?.id, "app-connection");
  assert.equal(confirmed.context.product, "g1");
  assert.equal(reply({ ...turn, text: "Unknown query" }, products, entries).kind, "contact");
  assert.equal(reply({ ...turn, text: "G1 emergency" }, products, entries).kind, "contact");
  assert.equal(
    reply({ ...turn, text: "G1 battery level" }, products, entries).guide?.id,
    "battery-status",
  );
  for (const suggestedGuide of ["private-reference", "pending-guide", "demo-201", "missing"]) {
    assert.equal(reply({ ...turn, suggestedGuide }, products, entries).kind, "contact");
  }
});

test("changing the model in prose rechecks applicability and preserves only the new question", () => {
  const first = ask("G1 device logs");
  const change = ask("Actually check the A2 controller connection", {
    context: first.context,
  });
  assert.equal(change.kind, "clarify");
  assert.equal(change.guide, undefined);
  const result = choose(change, "A2");
  assert.equal(result.guide?.id, "controller-connection");
  assert.equal(result.context.product, "a2");
  assert.equal(result.context.step, 0);
  assert.ok(result.guide?.steps.every((s) => s.check));
  assert.equal(ask("R1 device logs or app logs?").kind, "clarify");
});

test("log titles outrank incidental device mentions in imported keywords", () => {
  const common = entries.find((e) => e.id === "device-logs")!;
  const docs = [
    {
      ...common,
      id: "robot-upload",
      title: "How to upload robot logs",
      keywords: ["robot", "logs", "app"],
    },
    {
      ...common,
      id: "app-upload",
      title: "How to upload app logs",
      keywords: ["app", "logs", "robot"],
    },
  ];
  const query = (text: string) => reply({ text }, products, docs);
  assert.equal(query("G1 upload device logs").guide?.id, "robot-upload");
  assert.equal(query("G1 upload app logs").guide?.id, "app-upload");
  assert.equal(query("G1 upload logs").kind, "clarify");
});

test("published titles with numeric component names respect scope, risk and unknown codes", () => {
  const title = "Check the PC2 network link at 100 Mbps";
  const guide = {
    ...entries[0],
    id: "network-link",
    products: ["g1"],
    title,
    codes: [],
  };
  const answer = (text: string, product = "g1") => reply({ text, product }, products, [guide]);
  assert.equal(answer(title).guide?.id, guide.id);
  assert.equal(answer(title, "h2").guide, undefined);
  assert.equal(answer(title + " error XYZ-980").kind, "contact");
  assert.equal(answer(title + " overheating").reason, "Safety concern");
  const risk = { ...guide, title: "Battery overheating" };
  assert.equal(reply({ text: risk.title, product: "g1" }, products, [risk]).kind, "contact");
});

test("unexpected movement and electrical hazards always route to support", () => {
  for (const text of [
    "My robot is running away",
    "I can't stop it",
    "It starts walking by itself",
    "G1 fell over",
    "robot moves on its own",
    "battery short circuit",
    "electrical shock",
  ]) {
    assert.equal(ask(text).reason, "Safety concern", text);
  }
  const update = {
    ...entries[0],
    id: "assisted",
    products: ["h2"],
    title: "Assisted OTA firmware update",
    keywords: ["Internet remote connection", "Wi-Fi"],
    codes: [],
  };
  const answer = reply({ text: "How to connect Wi-Fi?", product: "h2" }, products, [update]);
  assert.equal(answer.guide, undefined);
});

test("generic log questions ignore unrelated procedures and ticket requests go to support", () => {
  const guides = [
    { ...entries[0], id: "audio", title: "No speaker output", keywords: ["logs", "upload logs"] },
    ...entries.slice(0, 2),
  ];
  for (const text of ["G1 logs", "G1 upload logs"]) {
    const result = reply({ text }, products, guides);
    assert.equal(result.kind, "clarify");
    assert.deepEqual(result.options?.map((o) => o.label).sort(), ["App logs", "Device logs"]);
  }
  for (const text of ["Create a work order", "I need to submit a ticket for G1 device logs"])
    assert.equal(ask(text).reason, "Requested support");
});
