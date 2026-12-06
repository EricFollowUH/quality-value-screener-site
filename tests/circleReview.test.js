import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { applyResearchEvidence } from "../server/lib/researchEvidence.js";
import { scoreCompany, classifyTemplate } from "../server/lib/liveScreener.js";
import { queryMarketSnapshot, reconcileReviewedSnapshot } from "../server/lib/marketSnapshot.js";
import { comparisonChartMessage, comparisonAverage, mergeSnapshotQuote, resolveSnapshotScores, reviewedBrowserFallback } from "../src/compareData.ts";

const asOf = "2026-12-06T00:00:00Z";
const template = "Stablecoins / financial infrastructure";
const metrics = {
  latestFiscalEnd: "2026-09-30", latestQuarterEnd: "2026-09-30", latestBalanceEnd: "2026-09-30",
  quarterAgeDays: 67, financialAgeDays: 67, companyFactsVerified: 1,
  totalRevenue: 319307000, quarterRevenueGrowth: 6.267831, operatingCashflow: 772073000,
  totalCash: 1699990000, totalDebt: null, operatingMargins: 1.074,
  returnOnEquity: 0.12, totalEquity: 3863888000, netIncome: 462904000, marketCap: 11500000000,
  trailingPE: 26.9, profitHistoryYears: 3, profitableYears: 2,
};
const raw = { ticker: "CRCL", name: "Circle Internet Group", sector: "Finance", industry: "Consumer Services",
  template: "AI / cloud / platform technology", totalScore: null, rankEligible: false, metrics };

test("uses the audited revenue, financing/operating split and disclosed zero", () => {
  const result = applyResearchEvidence("CRCL", metrics, asOf).metrics;
  assert.equal(classifyTemplate(raw.sector, raw.industry, raw.name, raw.ticker), template);
  assert.equal(result.totalRevenue, 3030568000);
  assert.ok(Math.abs(result.quarterRevenueGrowth - 0.16914833) < 1e-7);
  assert.ok(Math.abs(result.screeningQuarterGrowth - (-0.076607)) < 0.0001);
  assert.equal(result.operatingCashflow, 772073000);
  assert.equal(result.freeCashflow, 667456000);
  assert.equal(result.normalizedFreeCashflow, 425256000);
  assert.equal(result.totalDebt, 0);
  assert.equal(result.operatingLeaseDebt, 17218000);
  assert.equal(result.stablecoinDeposits, 73451092000);
  assert.equal(result.stablecoinReserveAssets, 73574857000);
  assert.equal(result.provenance.revenue.basis, "TTM");
  assert.equal(applyResearchEvidence("CRCL", result, asOf).metrics.normalizedFreeCashflow, 425256000);
});

test("never reuses the review for a newer period, before filing, or after expiry", () => {
  for (const [changed, time] of [
    [{ latestFiscalEnd: "2026-12-31" }, asOf],
    [{ latestBalanceEnd: "2026-12-31" }, asOf],
    [{ latestQuarterEnd: "2026-12-31" }, asOf],
    [{}, "2026-11-03T00:00:00Z"],
    [{}, "2027-04-01T00:00:00Z"],
  ]) {
    const result = applyResearchEvidence("CRCL", { ...metrics, ...changed }, time).metrics;
    assert.equal(result.researchNeedsRefresh, 1);
    assert.equal(result.quarterRevenueGrowth, null);
    assert.equal(result.totalDebt, null);
    assert.equal(result.fcfYield, null);
  }
});

test("both pathways use recurring evidence without making Circle rank eligible", () => {
  const live = scoreCompany({ ...raw, asOf });
  assert.equal(live.template, template);
  assert.ok(live.growth < 5);
  assert.notEqual(live.cashFlow, null);
  assert.notEqual(live.risk, null);
  assert.equal(live.rankEligible, false);
  assert.ok(!live.reviewFlags.some(flag => flag.includes("经营现金流异常大") || flag.includes("债务口径缺失")));
  const py = spawnSync("python3", ["-c", "import json,sys; from scripts.build_us_market_snapshot import evaluate_metrics; x=json.load(sys.stdin); print(json.dumps(evaluate_metrics('CRCL',x['template'],x['metrics'],x['asOf'])))"],
    { input: JSON.stringify({ template, metrics, asOf }), encoding: "utf8" });
  assert.equal(py.status, 0, py.stderr);
  const batch = JSON.parse(py.stdout);
  for (const key of ["totalRevenue", "operatingCashflow", "freeCashflow", "normalizedFreeCashflow", "totalDebt"]) {
    assert.equal(live.metrics[key], batch.metrics[key]);
  }
  for (const key of ["growth", "quality", "cashFlow", "valuation", "risk", "sustainability", "totalScore", "rankEligible"]) {
    assert.equal(live[key], batch[key], key);
  }
});

test("the market snapshot repairs stale Circle metrics without changing snapshot timestamps", () => {
  const snapshot = { generatedAt: asOf, source: "test", coverage: { incompleteCount: 1 }, scores: [raw] };
  const reviewed = reconcileReviewedSnapshot(snapshot, asOf);
  assert.equal(reviewed.generatedAt, asOf);
  assert.equal(reviewed.scores[0].template, template);
  assert.equal(reviewed.scores[0].rankEligible, false);
  assert.equal(queryMarketSnapshot(reviewed, { snapshotTickers: "CRCL" }).scores[0].ticker, "CRCL");
  assert.equal(queryMarketSnapshot(reviewed).scores.length, 0);
  assert.equal(snapshot.scores[0].template, raw.template);
});

test("comparison distinguishes a missing score from a filtered-out score and prefers server records", () => {
  assert.match(comparisonChartMessage("totalScore", 1), /暂无可比较的总分/);
  assert.match(comparisonChartMessage("growth", 1), /维度暂无可用评分/);
  assert.match(comparisonChartMessage("totalScore", 0), /当前筛选条件/);
  assert.equal(comparisonAverage([raw]), null);
  assert.equal(comparisonAverage([{ totalScore: 0 }, { totalScore: null }]), 0);
  assert.equal(resolveSnapshotScores(["CRCL"], [raw], [], [{ ...raw, template }]).found[0].template, template);
});

test("old browser snapshots do not display the known wrong score", () => {
  const fallback = reviewedBrowserFallback({ ...raw, growth: 5 });
  assert.equal(fallback.template, template);
  assert.equal(fallback.growth, null);
  assert.equal(fallback.rankEligible, false);
});

test("a verified newer filing suppresses the old review even before the daily snapshot catches up", () => {
  const previous = scoreCompany({ ...raw, asOf });
  const current = scoreCompany({ ...raw, asOf: "2027-02-11T00:00:00Z", metrics: {
    ...metrics, latestFiscalEnd: "2026-12-31", latestQuarterEnd: "2026-12-31", latestBalanceEnd: "2026-12-31",
  } });
  const merged = mergeSnapshotQuote(previous, current);
  assert.equal(merged.dataQuality.periodEnd, "2026-12-31");
  assert.equal(merged.totalScore, null);
  assert.equal(merged.metrics.normalizedFreeCashflow, null);
  const partial = scoreCompany({ ...raw, asOf: "2027-02-11T00:00:00Z", metrics: {
    ...metrics, latestBalanceEnd: "2026-12-31",
  } });
  assert.equal(mergeSnapshotQuote(previous, partial).totalScore, null);
});
