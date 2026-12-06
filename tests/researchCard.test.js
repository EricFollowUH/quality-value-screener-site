import test from "node:test";
import assert from "node:assert/strict";
import {
  appendResearchRevision, createResearchCard, readResearchRevisions, scenarioResult,
} from "../src/researchCard.ts";

test("converts positive exit EPS to price and reports price-only returns", () => {
  const result = scenarioResult("eps", { eps: "11", multiple: "11", price: "" }, "100", "2");
  assert.equal(result.exitPrice, 121);
  assert.equal(result.totalReturn, 0.21);
  assert.ok(Math.abs(result.annualized - 0.1) < 1e-12);
});

test("direct price works for a non-PE model, even without an entry price", () => {
  assert.deepEqual(scenarioResult("price", { eps: "-1", multiple: "20", price: "0" }, "", "3"), {
    exitPrice: 0, totalReturn: null, annualized: null,
  });
  assert.equal(scenarioResult("eps", { eps: "-1", multiple: "20", price: "" }, "100", "3"), null);
  assert.equal(scenarioResult("price", { price: "" }, "100", "3"), null);
  assert.equal(scenarioResult("price", { price: "80" }, "100", "").annualized, null);
  assert.equal(scenarioResult("price", { price: "80" }, "0", "3").totalReturn, null);
});

test("saves immutable revisions keyed by market plus ticker", () => {
  const stock = { market: "us", ticker: "NVDA", name: "NVIDIA" };
  const card = createResearchCard(stock);
  assert.equal(card.entryPrice, "");
  card.scenarios.base.eps = "10";
  const first = appendResearchRevision([], card, "v1", "2026-01-01T10:00:00Z");
  card.scenarios.base.eps = "12";
  const second = appendResearchRevision(first, card, "v2", "2026-01-02T10:00:00Z");
  const third = appendResearchRevision(second, createResearchCard({ ...stock, market: "cn" }), "v3", "2026-01-03T10:00:00Z");
  assert.equal(first[0].card.scenarios.base.eps, "10");
  assert.deepEqual(third.map((revision) => revision.card.stock.market), ["cn", "us", "us"]);
  assert.deepEqual(readResearchRevisions(JSON.stringify(third)), third);
});

test("rejects malformed browser storage without silently discarding saved work", () => {
  assert.deepEqual(readResearchRevisions(null), []);
  assert.throws(() => readResearchRevisions("not JSON"));
  assert.throws(() => readResearchRevisions('[{"id":"broken"}]'));
});
