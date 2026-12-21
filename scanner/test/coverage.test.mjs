import assert from "node:assert/strict";
import { test } from "node:test";
import { checks, coverage } from "../src/checks/index.mjs";
import { loadTopics } from "../src/spec.mjs";

test("every topic in the specification has a decision, and no check is orphaned", async () => {
  const c = coverage(await loadTopics());
  assert.deepEqual(
    c.undecided.map((t) => t.slug),
    [],
    "New spec page? Decide in scanner/src/checks/<category>.mjs whether it can be automated.",
  );
  assert.deepEqual(
    c.stale,
    [],
    "These checks have no spec page any more; delete them.",
  );
});

test("each check lives in the file of its topic's category", async () => {
  for (const topic of await loadTopics()) {
    const { default: own } = await import(
      `../src/checks/${topic.category}.mjs`
    );
    assert.ok(own[topic.slug], `${topic.slug} is not in ${topic.category}.mjs`);
  }
});

test("checks are well-formed, and say what is left to a human", () => {
  for (const [slug, c] of Object.entries(checks)) {
    assert.match(c.auto, /^(full|partial|manual)$/, slug);
    if (c.auto !== "full") assert.ok(c.left, `${slug} needs "left"`);
    if (c.auto !== "manual") assert.equal(typeof c.run, "function", slug);
  }
});
