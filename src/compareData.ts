import type { ScoreDimension, StockScore } from "./types";
import researchEvidence from "../research-evidence.json" with { type: "json" };

const quoteMetricKeys = ["previousClose", "percentChange"] as const;

export function resolveSnapshotScores(
  tickers: string[],
  currentScores: StockScore[],
  fullMarketScores: StockScore[],
  serverScores: StockScore[] = [],
) {
  const currentByTicker = new Map(currentScores.map((stock) => [stock.ticker, stock]));
  const fullMarketByTicker = new Map(fullMarketScores.map((stock) => [stock.ticker, stock]));
  const serverByTicker = new Map(serverScores.map((stock) => [stock.ticker, stock]));
  const found: StockScore[] = [];
  const missing: string[] = [];

  for (const ticker of tickers) {
    const stock = serverByTicker.get(ticker) ?? fullMarketByTicker.get(ticker) ?? currentByTicker.get(ticker);
    if (stock) found.push(stock);
    else missing.push(ticker);
  }

  return { found, missing };
}

export function reviewedBrowserFallback(stock: StockScore): StockScore {
  if (stock.ticker !== "CRCL") return stock;
  const mark = stock.metrics.stablecoinReviewVerified;
  const expires = researchEvidence.CRCL.expiresAt;
  if (mark === 1 && String(stock.metrics.latestFiscalEnd) === researchEvidence.CRCL.periodEnd &&
      new Date().toISOString().slice(0, 10) <= expires) return stock;
  return {
    ...stock, sector: "Finance", industry: "Stablecoins", template: researchEvidence.CRCL.template,
    totalScore: null, growth: null, quality: null, cashFlow: null, valuation: null, risk: null, sustainability: null,
    dataQuality: undefined, rankEligible: false, highQualityEligible: false,
    reasons: { growth: "", quality: "", cashFlow: "", valuation: "", risk: "", sustainability: "" },
    reviewFlags: ["离线快照未提供当前期稳定币核验数据；等待服务端核验。"],
    metricSources: {}, evidenceSources: [],
    metrics: { percentChange: stock.metrics.percentChange, latestFiscalEnd: stock.metrics.latestFiscalEnd,
      latestQuarterEnd: stock.metrics.latestQuarterEnd, latestBalanceEnd: stock.metrics.latestBalanceEnd,
      fundamentalsBasis: stock.metrics.fundamentalsBasis },
  };
}

export function comparisonChartMessage(sortKey: "totalScore" | ScoreDimension, visibleCount: number) {
  if (visibleCount === 0) return "当前筛选条件下没有可展示的对比记录";
  return sortKey === "totalScore" ? "所选股票暂无可比较的总分" : "所选股票在当前维度暂无可用评分";
}

export function comparisonAverage(stocks: Pick<StockScore, "totalScore">[]) {
  const scored = stocks.flatMap(({ totalScore }) => totalScore === null ? [] : [totalScore]);
  return scored.length ? scored.reduce((sum, score) => sum + score, 0) / scored.length : null;
}

export function mergeSnapshotQuote(snapshotStock: StockScore, liveStock: StockScore) {
  const previousPeriod = snapshotStock.dataQuality?.periodEnd;
  const livePeriods = [liveStock.dataQuality?.periodEnd, liveStock.metrics.latestQuarterEnd, liveStock.metrics.latestBalanceEnd];
  if (snapshotStock.ticker === "CRCL" && liveStock.template === researchEvidence.CRCL.template &&
      liveStock.metrics.companyFactsVerified === 1 && liveStock.modelVersion === snapshotStock.modelVersion &&
      previousPeriod && livePeriods.some((period) => period != null && /^\d{4}-\d{2}-\d{2}$/.test(String(period)) && String(period) > previousPeriod)) {
    // A newer filing also invalidates the previous audited figures when the new review is incomplete.
    return { ...snapshotStock, ...liveStock, name: snapshotStock.name };
  }
  if(liveStock.modelVersion===snapshotStock.modelVersion && liveStock.dataQuality?.complete && liveStock.metrics.latestFiscalEnd===snapshotStock.metrics.latestFiscalEnd) {
    return {...snapshotStock,...liveStock,name:snapshotStock.name};
  }
  const metrics = { ...snapshotStock.metrics };
  for (const key of quoteMetricKeys) {
    const value = liveStock.metrics?.[key];
    if (value != null) metrics[key] = value;
  }

  return {
    ...snapshotStock,
    currentPrice: liveStock.currentPrice ?? snapshotStock.currentPrice,
    quoteAsOf: liveStock.quoteAsOf ?? snapshotStock.quoteAsOf,
    metrics
  };
}
