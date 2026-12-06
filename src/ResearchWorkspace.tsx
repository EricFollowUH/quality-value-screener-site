import { useEffect, useRef, useState } from "react";
import { ArrowDownToLine, BookOpen, ChartNoAxesCombined, ClipboardCheck, History, Save, X } from "lucide-react";
import {
  appendResearchRevision, createResearchCard, readResearchRevisions, researchKey,
  researchStatuses, researchStorageKey, scenarioKeys, scenarioResult,
} from "./researchCard";
import type { ResearchCard, ResearchRevision, ResearchStock } from "./researchCard";

type ResearchQuote = { price: number; asOf: string };
const examples = [
  { market: "us", ticker: "NVDA", name: "NVIDIA", question: "财务口径", cue: "对照同期间营收、毛利和资本开支原文，确认数据标签变更没有造成漏取或跨期混算。" },
  { market: "us", ticker: "PAYS", name: "Paysign", question: "现金归属", cue: "把客户预存款变动从经营现金流分析中单列，核对主要客户续约、集中度与收入影响。" },
  { market: "us", ticker: "MU", name: "Micron", question: "存储周期", cue: "分别记录 DRAM、NAND 和 HBM 的产品结构，测试中周期价格、利用率和资本开支下的盈利。" },
  { market: "us", ticker: "CRCL", name: "Circle", question: "利润留存", cue: "拆开流通规模、储备收益率、渠道分成及非利息收入，检验规模增长能否转化成股东现金流。" },
] as const;

function loadResearch() {
  try {
    return { revisions: readResearchRevisions(localStorage.getItem(researchStorageKey)), error: "" };
  } catch {
    return { revisions: [], error: "研究存档无法读取。现有数据未被覆盖。" };
  }
}

const dateLabel = (date: string) => new Date(date).toLocaleString("zh-CN", {
  year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
});
const formatPercent = new Intl.NumberFormat("zh-CN", {
  style: "percent", maximumFractionDigits: 1, signDisplay: "exceptZero",
});

export default function ResearchWorkspace({ stock, quote, onClose }: {
  stock: ResearchStock; quote?: ResearchQuote; onClose: () => void;
}) {
  const [library, setLibrary] = useState(loadResearch);
  const [draft, setDraft] = useState(() =>
    library.revisions.find((item) => researchKey(item.card.stock) === researchKey(stock))?.card ?? createResearchCard(stock));
  const [baseline, setBaseline] = useState(() => JSON.stringify(draft));
  const [message, setMessage] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const dirty = JSON.stringify(draft) !== baseline;
  const key = researchKey(draft.stock);
  const activeQuote = researchKey(stock) === key ? quote : undefined;
  const example = examples.find((item) => researchKey(item) === key);
  const history = library.revisions.filter((revision) => researchKey(revision.card.stock) === key);
  const savedCards = [...new Map([...library.revisions].reverse().map((revision) =>
    [researchKey(revision.card.stock), revision.card.stock])).values()].reverse();

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  function update<Key extends keyof ResearchCard>(field: Key, value: ResearchCard[Key]) {
    setDraft((card) => ({ ...card, [field]: value }));
    setMessage("");
  }
  function mayLeave() {
    return !dirty || window.confirm("有未保存的更改。放弃这些更改？");
  }
  function openCard(card: ResearchCard) {
    if (!mayLeave()) return;
    setDraft(card);
    setBaseline(JSON.stringify(card));
    setMessage("");
    dialog.current?.querySelector(".research-main")?.scrollTo({ top: 0 });
  }
  function switchCard(next: ResearchStock) {
    if (researchKey(next) === key) return;
    openCard(library.revisions.find((item) => researchKey(item.card.stock) === researchKey(next))?.card ??
      createResearchCard({ market: next.market, ticker: next.ticker, name: next.name }));
  }
  function close() {
    if (!mayLeave()) return;
    dialog.current?.close();
    onClose();
  }
  function save() {
    if (!dirty) return;
    if (draft.status === "模拟组合候选") {
      const required = [
        draft.business, draft.drivers, draft.evidence, draft.earnings, draft.priceExpectation,
        draft.priceAsOf, draft.benchmark, draft.risk, draft.disproof, draft.reviewDate,
      ];
      const scenarios = scenarioKeys.map((name) => scenarioResult(draft.method, draft.scenarios[name], draft.entryPrice, draft.years));
      if (required.some((value) => !value.trim()) || scenarios.some((result, index) =>
        result?.annualized == null || !draft.scenarios[scenarioKeys[index]].assumption.trim())) {
        setMessage("标记为模拟组合候选前，请补齐研究依据、三情景、基准、风险和复盘日期；也可以先保存为「等证据」。");
        return;
      }
      const prices = scenarios.map((result) => result!.exitPrice);
      if (prices[0] > prices[1] || prices[1] > prices[2]) {
        setMessage("请核对三情景顺序：悲观、基准、乐观的期末每股价值应依次不降低。");
        return;
      }
    }
    try {
      const current = readResearchRevisions(localStorage.getItem(researchStorageKey));
      const next = appendResearchRevision(current, draft, crypto.randomUUID(), new Date().toISOString());
      localStorage.setItem(researchStorageKey, JSON.stringify(next));
      setLibrary({ revisions: next, error: "" });
      setBaseline(JSON.stringify(draft));
      setMessage("已保存新版本");
    } catch {
      setMessage("无法保存到浏览器。内容仍在编辑区，请先保留笔记。");
    }
  }
  function exportResearch() {
    try {
      const current = readResearchRevisions(localStorage.getItem(researchStorageKey));
      const url = URL.createObjectURL(new Blob([JSON.stringify({ version: 1, revisions: current }, null, 2)], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "quality-value-research.json";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setMessage("无法导出研究存档。");
    }
  }

  const notes = (field: "business" | "drivers" | "evidence" | "earnings" | "priceExpectation" | "risk" | "disproof" | "review", label: string) =>
    <label className="research-field">{label}<textarea rows={2} maxLength={4000} value={draft[field]} onChange={(event) => update(field, event.target.value)} /></label>;

  return (
    <dialog ref={dialog} className="research-dialog" aria-labelledby="research-title"
      onCancel={(event) => { event.preventDefault(); close(); }}>
      <div className="research-shell">
        <header className="research-header">
          <div><p className="eyebrow">Quality Value</p><h2 id="research-title">投资研究台</h2></div>
          <button type="button" className="research-icon" onClick={close} aria-label="关闭研究台" title="关闭研究台"><X size={20} /></button>
        </header>
        <div className="research-body">
          <nav className="research-nav" aria-label="研究卡">
            <h3>我的研究</h3>
            {[stock, ...savedCards.filter((item) => researchKey(item) !== researchKey(stock))].map((item) => (
              <button type="button" key={researchKey(item)} aria-current={researchKey(item) === key ? "true" : undefined}
                onClick={() => switchCard(item)}><strong>{item.ticker}</strong><small>{item.market === "us" ? "美股" : "A 股"}</small></button>
            ))}
            <h3>案例底稿</h3>
            {examples.map((item) => (
              <button type="button" key={item.ticker} aria-current={researchKey(item) === key ? "true" : undefined}
                onClick={() => switchCard(item)}><strong>{item.ticker}</strong><small>{item.question}</small></button>
            ))}
          </nav>
          <form className="research-main" id="research-form" onSubmit={(event) => { event.preventDefault(); save(); }}>
            <div className="research-company">
              <div><p className="eyebrow">研究卡 · {draft.stock.market === "us" ? "美股 · USD" : "A 股 · CNY"}</p>
                <h3>{draft.stock.ticker}</h3><p>{draft.stock.name}</p></div>
              <label className="research-field">研究状态<select value={draft.status} onChange={(event) => update("status", event.target.value as ResearchCard["status"])}>
                {researchStatuses.map((status) => <option key={status}>{status}</option>)}
              </select></label>
            </div>
            {example && <p className="research-case"><strong>案例 · {example.question}：</strong>{example.cue}</p>}
            <section className="research-section" aria-labelledby="research-business">
              <h4 id="research-business"><BookOpen size={17} /> 经营与证据</h4>
              <div className="research-grid">
                {notes("business", "商业模式与产业链位置")}
                {notes("drivers", "决定盈利的关键变量")}
                {notes("evidence", "证据、来源链接与财报期间")}
                {notes("earnings", "报告盈利、市场预期与正常化调整")}
              </div>
            </section>
            <section className="research-section" aria-labelledby="research-valuation">
              <h4 id="research-valuation"><ChartNoAxesCombined size={17} /> 三情景估值</h4>
              <div className="research-grid quote-fields">
                <label className="research-field">参考股价<input type="number" min="0" step="any" value={draft.entryPrice}
                  onChange={(event) => update("entryPrice", event.target.value)} /></label>
                <label className="research-field">参考价格日期或时间<input value={draft.priceAsOf} maxLength={60}
                  onChange={(event) => update("priceAsOf", event.target.value)} /></label>
                <label className="research-field">情景期限（年）<input type="number" min="0" step="any" value={draft.years}
                  onChange={(event) => update("years", event.target.value)} /></label>
                <label className="research-field">估值口径<select value={draft.method} onChange={(event) => update("method", event.target.value as ResearchCard["method"])}>
                  <option value="eps">正常化 EPS × P/E</option><option value="price">自填期末每股价值</option>
                </select></label>
              </div>
              {activeQuote && <button type="button" className="research-text-button" onClick={() => {
                setDraft((card) => ({ ...card, entryPrice: String(activeQuote.price), priceAsOf: activeQuote.asOf }));
                setMessage("");
              }}>采用站内行情 · {dateLabel(activeQuote.asOf)}</button>}
              <div className="research-scenarios">
                {scenarioKeys.map((name, index) => {
                  const scenario = draft.scenarios[name];
                  const title = ["悲观", "基准", "乐观"][index];
                  const result = scenarioResult(draft.method, scenario, draft.entryPrice, draft.years);
                  const numberField = (field: "eps" | "multiple" | "price", label: string) =>
                    <label className="research-field">{label}<input aria-label={`${title}${label}`} type="number"
                      min={field === "eps" ? undefined : 0} step="any" value={scenario[field]}
                      onChange={(event) => update("scenarios", { ...draft.scenarios, [name]: { ...scenario, [field]: event.target.value } })} /></label>;
                  return <fieldset key={name} className="research-scenario">
                    <legend>{title}</legend>
                    <label className="research-field">经营和估值假设<textarea aria-label={`${title}情景假设`} rows={2} maxLength={1000} value={scenario.assumption}
                      onChange={(event) => update("scenarios", { ...draft.scenarios, [name]: { ...scenario, assumption: event.target.value } })} /></label>
                    <div className="research-case-inputs">{draft.method === "eps" ? <>
                      {numberField("eps", "期末 EPS")}{numberField("multiple", "期末 P/E")}
                    </> : numberField("price", "期末每股价值")}</div>
                    <dl>
                      <div><dt>期末价</dt><dd>{result ? new Intl.NumberFormat("zh-CN", { style: "currency", currency: draft.stock.market === "us" ? "USD" : "CNY" }).format(result.exitPrice) : "—"}</dd></div>
                      <div><dt>价格变动</dt><dd>{result?.totalReturn == null ? "—" : formatPercent.format(result.totalReturn)}</dd></div>
                      <div><dt>年化价格变动</dt><dd>{result?.annualized == null ? "—" : formatPercent.format(result.annualized)}</dd></div>
                    </dl>
                  </fieldset>;
                })}
              </div>
              <p className="research-note">情景测算不含分红、费用或税费，不是收益预测。非正盈利不使用 P/E 估值。</p>
              {notes("priceExpectation", "现价隐含的预期与我们的分歧")}
            </section>
            <section className="research-section" aria-labelledby="research-review">
              <h4 id="research-review"><ClipboardCheck size={17} /> 模拟决策与复盘</h4>
              <div className="research-grid">
                <label className="research-field">比较基准<input value={draft.benchmark} maxLength={160} onChange={(event) => update("benchmark", event.target.value)} /></label>
                <label className="research-field">下次复盘日期<input type="date" value={draft.reviewDate} onChange={(event) => update("reviewDate", event.target.value)} /></label>
                {notes("risk", "下行风险与组合重叠")}
                {notes("disproof", "什么事实会推翻判断")}
              </div>
              {notes("review", "复盘记录：变化、原因与新决定")}
            </section>
            {history.length > 0 && <details className="research-history">
              <summary><History size={16} /> 历史版本（{history.length}）</summary>
              <ul>{history.map((revision) => <li key={revision.id}>
                <button className="research-text-button" type="button" onClick={() => openCard(revision.card)}>{dateLabel(revision.savedAt)}</button>
                <span>{revision.card.status}</span>
              </li>)}</ul>
            </details>}
          </form>
        </div>
        <footer className="research-footer">
          <div><p className="research-note">研究笔记仅存于本浏览器，不上传。</p>
            <p role="status" className="research-message">{message || library.error || (dirty ? "未保存" : "")}</p></div>
          <div className="research-actions">
            <button className="research-icon" type="button" onClick={exportResearch} disabled={!library.revisions.length}
              aria-label="导出存档" title="导出存档"><ArrowDownToLine size={17} /></button>
            <button className="research-primary" type="submit" form="research-form" disabled={!dirty}><Save size={16} /> 保存版本</button>
          </div>
        </footer>
      </div>
    </dialog>
  );
}
