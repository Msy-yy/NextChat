import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { splitText } from "../lib/import";
test("reviewable drafts retain evidence, model scope, steps and code", () => {
  const entries = splitText(readFileSync("public/sample-sops.txt", "utf8"), "demo.txt");
  assert.equal(entries.length, 2);
  assert.deepEqual(entries[1].products, ["r1", "go2"]);
  assert.deepEqual(entries[1].codes, ["DEMO-317"]);
  assert.equal(entries[1].steps.length, 3);
  assert.equal(entries[0].visibility, "internal");
  assert.equal(entries[0].status, "draft");
  assert.match(entries[0].source, /nickname/);
  assert.doesNotMatch(entries[1].source, /nickname/);
});
test("technical section numbering is not a step or a watermark", () => {
  const sections = splitText(
    "1.1 Find the app\nUNITREE\n1.1.1 Open it\n1.1.2 Confirm\n1.2 Topic\nLook up the version",
  );
  assert.equal(sections[0].steps.length, 2);
  assert.equal(sections[1].section, "1.2");
  assert.equal(sections[1].summary, "Look up the version");
  assert.throws(() => splitText(""));
});
