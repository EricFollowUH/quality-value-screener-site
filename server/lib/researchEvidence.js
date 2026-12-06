import evidence from '../../research-evidence.json' with {type:'json'};
export const researchedTemplate = ticker => evidence[ticker]?.template;
export const STABLECOIN_TEMPLATE = "Stablecoins / financial infrastructure";
export const requiresStablecoinReview = ticker => Boolean(evidence[ticker]?.stablecoin);

function applyStablecoinReview(item, metrics, valid) {
  const p = metrics.provenance ?? {};
  const { revenue, operatingIncome, netIncome, operatingCashflow, capex, capitalizedSoftware, ...otherSources } = p;
  if (!valid) return {
    ...metrics, researchNeedsRefresh: 1, stablecoinReviewVerified: 0,
    totalRevenue: null, quarterRevenueGrowth: null, quarterEarningsGrowth: null, revenueGrowth: null,
    operatingMargins: null, grossMargins: null, screeningQuarterGrowth: null, normalizedFreeCashflow: null,
    normalizedRevenue: null, freeCashflow: null, fcfYield: null, totalDebt: null, debtToEquity: null,
    arcPresaleCash: null, arcPresaleRevenue: null, stablecoinDeposits: null, stablecoinReserveAssets: null,
    quarterReserveIncome: null, quarterDistributionCosts: null, quarterRetainedRevenueMargin: null,
    trailingPE: null, provenance: otherSources,
  };
  const { annual, ytd, priorYtd, quarter, balance, presale } = item.stablecoin;
  const ttm = key => annual[key] + ytd[key] - priorYtd[key];
  const totalRevenue = ttm("revenue");
  const ocf = ttm("ocf");
  const freeCashflow = ocf - ttm("capex") - ttm("software");
  const normalizedFreeCashflow = freeCashflow - presale.ttmCashReceipts;
  const parentIncome = ttm("parentIncome");
  const provenance = Object.fromEntries(Object.entries({
    revenue: "revenue", operatingIncome: "operatingIncome", netIncome: "parentIncome",
    operatingCashflow: "ocf", capex: "capex", capitalizedSoftware: "software",
  }).map(([metric, field]) => [metric, {
    url: item.sources[0], annualUrl: item.sources[1], annualEnd: item.stablecoin.annualEnd,
    priorYtdEnd: item.stablecoin.priorYtdEnd, end: item.periodEnd,
    filed: item.filedAt, basis: "TTM", value: ttm(field), derived: "FY + comparable YTD - prior YTD",
  }]));
  return {
    ...metrics, stablecoinReviewVerified: 1, researchNeedsRefresh: null,
    totalRevenue, revenueGrowth: null, quarterEarningsGrowth: null,
    quarterRevenueGrowth: quarter.revenue / quarter.priorRevenue - 1,
    screeningQuarterGrowth: (quarter.revenue - presale.quarterRevenue) / quarter.priorRevenue - 1,
    quarterReserveIncome: quarter.reserveIncome, quarterDistributionCosts: quarter.distributionCosts,
    quarterRetainedRevenueMargin: (quarter.revenue - quarter.distributionCosts) / quarter.revenue,
    arcPresaleRevenue: presale.quarterRevenue, arcPresaleCash: presale.ttmCashReceipts,
    netIncome: parentIncome, latestPeriodNetIncome: ytd.parentIncome,
    operatingIncome: ttm("operatingIncome"), ebitda: ttm("operatingIncome"), grossMargins: null,
    operatingMargins: ttm("operatingIncome") / totalRevenue, returnOnEquity: parentIncome / balance.equity,
    totalEquity: balance.equity, totalCash: balance.cash, totalDebt: balance.financingDebt,
    debtToEquity: balance.financingDebt / balance.equity, operatingLeaseDebt: balance.operatingLease,
    stablecoinDeposits: balance.deposits, stablecoinReserveAssets: balance.segregatedReserves,
    customerFundsChange: null, operatingCashflow: ocf, economicOperatingCashflow: ocf,
    capex: ttm("capex"), capitalizedSoftware: ttm("software"), ownerCashflow: null,
    freeCashflow, normalizedFreeCashflow, normalizedRevenue: totalRevenue - presale.quarterRevenue,
    fcfYield: metrics.marketCap > 0 ? normalizedFreeCashflow / metrics.marketCap : null,
    trailingPE: metrics.marketCap > 0 && parentIncome > 0 ? metrics.marketCap / parentIncome : null,
    fundamentalsBasis: "TTM", financialFiledAt: item.filedAt,
    provenance: { ...otherSources, ...provenance },
  };
}

export function applyResearchEvidence(ticker, metrics, asOf=new Date().toISOString()) {
  const item=evidence[ticker];
  if(!item) return {metrics, sources:[]};
  const matches=String(metrics.latestFiscalEnd)===item.periodEnd;
  if (item.stablecoin) {
    const date = asOf.slice(0, 10);
    const valid = matches && metrics.latestQuarterEnd === item.periodEnd && metrics.latestBalanceEnd === item.periodEnd &&
      metrics.companyFactsVerified === 1 && date >= item.filedAt && date <= item.expiresAt;
    return { metrics: applyStablecoinReview(item, metrics, valid), sources: valid ? item.sources : [] };
  }
  const valid=asOf.slice(0,10)<=item.expiresAt && matches;
  let updated=valid ? {...metrics,...item.metrics,noncashReversalShare:metrics.latestPeriodNetIncome>0 && item.metrics.noncashReversalParentImpact!=null ? item.metrics.noncashReversalParentImpact/metrics.latestPeriodNetIncome : null} : {...metrics,researchNeedsRefresh:1};
  if(valid && item.metrics.customerFundsChange!=null && updated.operatingCashflow!=null) {
    updated.economicOperatingCashflow=updated.operatingCashflow-updated.customerFundsChange;
    updated.freeCashflow=updated.capex==null?null:updated.economicOperatingCashflow-Math.abs(updated.capex)-Math.abs(updated.capitalizedSoftware??0)-Math.abs(updated.intangibleInvestment??0);
    updated.fcfYield=updated.freeCashflow!=null && updated.marketCap>0?updated.freeCashflow/updated.marketCap:null;
    updated.ownerCashflow=null;
  }
  return {metrics:updated,sources:item.sources,note:item.note};
}
