export const researchStorageKey = "quality-value.research.v1";
export const scenarioKeys = ["bear", "base", "bull"] as const;
export const researchStatuses = ["概念待核验", "等证据", "等价格", "模拟组合候选", "停止跟踪"] as const;

export type ResearchStock = { market: "us" | "cn"; ticker: string; name: string };
type Scenario = { eps: string; multiple: string; price: string; assumption: string };
export type ResearchCard = ReturnType<typeof createResearchCard>;
export type ResearchRevision = { id: string; savedAt: string; card: ResearchCard };

export function researchKey(stock: ResearchStock) {
  return `${stock.market}:${stock.ticker}`;
}

const emptyScenario = (): Scenario => ({ eps: "", multiple: "", price: "", assumption: "" });

export function createResearchCard(stock: ResearchStock) {
  return {
    stock, business: "", drivers: "", evidence: "", earnings: "", priceExpectation: "",
    entryPrice: "", priceAsOf: "", years: "", method: "eps" as "eps" | "price",
    scenarios: { bear: emptyScenario(), base: emptyScenario(), bull: emptyScenario() },
    status: researchStatuses[0] as (typeof researchStatuses)[number],
    benchmark: "", risk: "", disproof: "", reviewDate: "", review: "",
  };
}

function numberInput(value: string) {
  const parsed = value.trim() ? Number(value) : NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

export function scenarioResult(method: ResearchCard["method"], row: Scenario, entry: string, horizon: string) {
  const eps = method === "eps" ? numberInput(row.eps) : null;
  const multiple = method === "eps" ? numberInput(row.multiple) : null;
  const exitPrice = method === "price"
    ? numberInput(row.price)
    : eps !== null && eps > 0 && multiple !== null && multiple > 0 ? eps * multiple : null;
  if (exitPrice === null || exitPrice < 0 || !Number.isFinite(exitPrice)) return null;

  const price = numberInput(entry);
  const years = numberInput(horizon);
  const totalReturn = price !== null && price > 0 ? (exitPrice - price) / price : null;
  const annualized = price !== null && price > 0 && years !== null && years > 0
    ? (exitPrice / price) ** (1 / years) - 1 : null;
  return {
    exitPrice,
    totalReturn: Number.isFinite(totalReturn) ? totalReturn : null,
    annualized: Number.isFinite(annualized) ? annualized : null,
  };
}

export function appendResearchRevision(revisions: ResearchRevision[], card: ResearchCard, id: string, savedAt: string) {
  return [{ id, savedAt, card: structuredClone(card) }, ...revisions];
}

export function readResearchRevisions(raw: string | null): ResearchRevision[] {
  if (raw === null) return [];
  const value = JSON.parse(raw);
  if (!Array.isArray(value) || !value.every((revision) => {
    const card = revision?.card;
    const stock = card?.stock;
    if (typeof revision?.id !== "string" || typeof revision.savedAt !== "string" ||
        !Number.isFinite(Date.parse(revision.savedAt)) ||
        !["us", "cn"].includes(stock?.market) || typeof stock.ticker !== "string" ||
        !stock.ticker || typeof stock.name !== "string" ||
        !["eps", "price"].includes(card.method) || !researchStatuses.includes(card.status)) return false;
    const defaults = createResearchCard(stock);
    return Object.entries(defaults).every(([key, value]) => typeof value !== "string" || typeof card[key] === "string") &&
      scenarioKeys.every((key) => ["eps", "multiple", "price", "assumption"].every((field) =>
        typeof card.scenarios?.[key]?.[field] === "string"));
  })) throw new Error("Invalid research records");
  return value;
}
