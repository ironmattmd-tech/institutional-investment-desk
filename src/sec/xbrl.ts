/**
 * Extraction des fondamentaux depuis l'API SEC companyfacts (XBRL) et calcul des métriques long terme.
 * Principes :
 * - une valeur annuelle = un fait de durée 330-400 jours issu d'un dépôt annuel (10-K, 20-F, 40-F, + /A) ;
 *   en cas de retraitement, la valeur du dépôt le plus récent l'emporte ;
 * - plusieurs concepts équivalents sont essayés par ordre de priorité, période par période (les sociétés changent de tag) ;
 * - chaque point garde son concept, son numéro d'accession et sa date de dépôt (traçabilité) ;
 * - aucune valeur n'est inventée : une métrique sans données suffisantes vaut null.
 */

export interface XbrlFact { start?: string; end: string; val: number; accn: string; fy?: number; fp?: string; form: string; filed: string; frame?: string }
export interface CompanyFacts { cik: number; entityName: string; facts: Record<string, Record<string, { label?: string; units: Record<string, XbrlFact[]> }>> }

type Tax = "us-gaap" | "ifrs-full";
type Kind = "money" | "perShare" | "shares";

const ANNUAL_FORMS = new Set(["10-K", "10-K/A", "20-F", "20-F/A", "40-F", "40-F/A", "10-KT", "10-KT/A"]);
const QUARTER_FORMS = new Set(["10-Q", "10-Q/A", "6-K", "6-K/A"]);

/** Concepts par ordre de priorité. */
export const CONCEPTS: Record<string, { kind: Kind; instant?: boolean; "us-gaap": string[]; "ifrs-full": string[] }> = {
  revenue: { kind: "money", "us-gaap": ["RevenueFromContractWithCustomerExcludingAssessedTax", "Revenues", "RevenueFromContractWithCustomerIncludingAssessedTax", "SalesRevenueNet", "SalesRevenueGoodsNet", "RevenuesNetOfInterestExpense"], "ifrs-full": ["Revenue", "RevenueFromContractsWithCustomers"] },
  operating_income: { kind: "money", "us-gaap": ["OperatingIncomeLoss"], "ifrs-full": ["ProfitLossFromOperatingActivities"] },
  pretax_income: { kind: "money", "us-gaap": ["IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest", "IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments"], "ifrs-full": ["ProfitLossBeforeTax"] },
  income_tax: { kind: "money", "us-gaap": ["IncomeTaxExpenseBenefit"], "ifrs-full": ["IncomeTaxExpenseContinuingOperations"] },
  net_income: { kind: "money", "us-gaap": ["NetIncomeLoss", "ProfitLoss", "NetIncomeLossAvailableToCommonStockholdersBasic"], "ifrs-full": ["ProfitLossAttributableToOwnersOfParent", "ProfitLoss"] },
  eps_diluted: { kind: "perShare", "us-gaap": ["EarningsPerShareDiluted", "EarningsPerShareBasicAndDiluted"], "ifrs-full": ["DilutedEarningsLossPerShare", "BasicAndDilutedEarningsLossPerShare"] },
  cfo: { kind: "money", "us-gaap": ["NetCashProvidedByUsedInOperatingActivities", "NetCashProvidedByUsedInOperatingActivitiesContinuingOperations"], "ifrs-full": ["CashFlowsFromUsedInOperatingActivities"] },
  capex: { kind: "money", "us-gaap": ["PaymentsToAcquirePropertyPlantAndEquipment", "PaymentsToAcquireProductiveAssets"], "ifrs-full": ["PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities", "PurchaseOfPropertyPlantAndEquipment"] },
  dividends: { kind: "money", "us-gaap": ["PaymentsOfDividendsCommonStock", "PaymentsOfDividends"], "ifrs-full": ["DividendsPaidClassifiedAsFinancingActivities"] },
  buybacks: { kind: "money", "us-gaap": ["PaymentsForRepurchaseOfCommonStock"], "ifrs-full": ["PaymentsToAcquireOrRedeemEntitysShares"] },
  shares_diluted: { kind: "shares", "us-gaap": ["WeightedAverageNumberOfDilutedSharesOutstanding", "WeightedAverageNumberOfShareOutstandingBasicAndDiluted"], "ifrs-full": ["AdjustedWeightedAverageShares", "WeightedAverageShares"] },
  equity: { kind: "money", instant: true, "us-gaap": ["StockholdersEquity", "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest"], "ifrs-full": ["EquityAttributableToOwnersOfParent", "Equity"] },
  cash: { kind: "money", instant: true, "us-gaap": ["CashAndCashEquivalentsAtCarryingValue", "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents", "Cash"], "ifrs-full": ["CashAndCashEquivalents"] },
  debt_total: { kind: "money", instant: true, "us-gaap": ["LongTermDebt", "DebtLongtermAndShorttermCombinedAmount"], "ifrs-full": [] },
  debt_noncurrent: { kind: "money", instant: true, "us-gaap": ["LongTermDebtNoncurrent", "LongTermDebtAndCapitalLeaseObligations"], "ifrs-full": ["NoncurrentPortionOfNoncurrentBorrowings", "LongtermBorrowings"] },
  debt_current: { kind: "money", instant: true, "us-gaap": ["LongTermDebtCurrent", "DebtCurrent"], "ifrs-full": ["CurrentPortionOfNoncurrentBorrowings", "ShorttermBorrowings"] },
};

const days = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000;

function unitKey(units: Record<string, XbrlFact[]>, kind: Kind, currency: string | null): string | null {
  const keys = Object.keys(units);
  if (kind === "shares") return keys.includes("shares") ? "shares" : null;
  if (kind === "perShare") {
    const k = currency ? `${currency}/shares` : keys.find((x) => /^[A-Z]{3}\/shares$/.test(x));
    return k && keys.includes(k) ? k : null;
  }
  if (currency) return keys.includes(currency) ? currency : null;
  return keys.includes("USD") ? "USD" : keys.find((x) => /^[A-Z]{3}$/.test(x)) ?? null;
}

export function pickTaxonomy(cf: CompanyFacts): Tax | null {
  const has = (t: Tax) => CONCEPTS.revenue[t].concat(CONCEPTS.net_income[t]).some((c) => cf.facts[t]?.[c]);
  if (has("us-gaap")) return "us-gaap";
  if (has("ifrs-full")) return "ifrs-full";
  return null;
}

/** Devise de reporting : celle du résultat net annuel le plus récent. */
export function reportingCurrency(cf: CompanyFacts, tax: Tax): string | null {
  let best: { filed: string; cur: string } | null = null;
  for (const c of CONCEPTS.net_income[tax].concat(CONCEPTS.revenue[tax])) {
    const u = cf.facts[tax]?.[c]?.units;
    if (!u) continue;
    for (const [k, arr] of Object.entries(u)) {
      if (!/^[A-Z]{3}$/.test(k)) continue;
      for (const f of arr) if (ANNUAL_FORMS.has(f.form) && (!best || f.filed > best.filed)) best = { filed: f.filed, cur: k };
    }
  }
  return best?.cur ?? null;
}

export interface Point { end: string; start?: string; val: number; concept: string; accn: string; filed: string; form: string }

/** Toutes les valeurs dédoublonnées (dernier dépôt gagnant) d'une métrique, par période. */
function collect(cf: CompanyFacts, tax: Tax, key: string, currency: string | null, filter: (f: XbrlFact) => boolean): Map<string, Point> {
  const def = CONCEPTS[key];
  const out = new Map<string, Point>();
  def[tax].forEach((concept) => {
    const units = cf.facts[tax]?.[concept]?.units;
    if (!units) return;
    const uk = unitKey(units, def.kind, currency);
    if (!uk) return;
    const local = new Map<string, Point>();
    for (const f of units[uk]) {
      if (typeof f.val !== "number" || !filter(f)) continue;
      const k = def.instant ? f.end : `${f.start}|${f.end}`;
      const cur = local.get(k);
      if (!cur || f.filed > cur.filed || (f.filed === cur.filed && f.accn > cur.accn)) local.set(k, { end: f.end, start: f.start, val: f.val, concept, accn: f.accn, filed: f.filed, form: f.form });
    }
    // Priorité : un concept prioritaire n'est pas remplacé par un concept de rang inférieur pour la même période.
    for (const [k, p] of local) if (!out.has(k)) out.set(k, p);
  });
  return out;
}

const isAnnualDuration = (f: XbrlFact) => !!f.start && ANNUAL_FORMS.has(f.form) && days(f.start, f.end) >= 330 && days(f.start, f.end) <= 400;

export interface AnnualRow {
  fy_end: string; revenue: number | null; operating_income: number | null; pretax_income: number | null; income_tax: number | null;
  net_income: number | null; eps_diluted: number | null; cfo: number | null; capex: number | null; fcf: number | null;
  dividends: number | null; buybacks: number | null; shares_diluted: number | null;
  equity: number | null; cash: number | null; debt: number | null; filed: string | null; accn: string | null;
}

export interface Fundamentals {
  taxonomy: Tax; currency: string | null; entity_name: string;
  annual: AnnualRow[];                      // du plus ancien au plus récent, 11 exercices max
  quarters: { end: string; revenue: number | null; net_income: number | null; eps_diluted: number | null; derived_q4: boolean }[];
  ttm: { as_of: string; basis: "FY" | "FY+YTD"; revenue: number | null; operating_income: number | null; net_income: number | null; cfo: number | null; capex: number | null; fcf: number | null } | null;
  concepts_used: Record<string, string[]>;
  splits: SplitEvent[];                     // splits détectés ; BPA et nombres d'actions sont ramenés à la base actuelle
  last_filed: string | null;
}

export interface SplitEvent { factor: number; effective_before: string; evidence: number }

const SPLIT_RATIOS = [1.5, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 20, 25, 30, 40, 50, 100];
const snapRatio = (r: number) => {
  const inv = r < 1, x = inv ? 1 / r : r;
  const s = SPLIT_RATIOS.find((k) => Math.abs(x / k - 1) < 0.03);
  return s ? (inv ? 1 / s : s) : null;
};

/**
 * Splits détectés dans les dépôts eux-mêmes : après un split, la société republie le BPA des périodes passées
 * divisé par le ratio. Pour une même période, deux dépôts successifs dont les BPA diffèrent d'un ratio usuel
 * (2, 3, 4, 5, 10, 20, 25…) signalent un split, à condition qu'au moins deux périodes distinctes le confirment.
 * effective_before = premier dépôt publiant les valeurs ajustées : toute valeur par action déposée avant doit être ajustée.
 */
export function detectSplits(cf: CompanyFacts, tax: Tax, currency: string | null): SplitEvent[] {
  const cands: { factor: number; first_new: string }[] = [];
  for (const concept of CONCEPTS.eps_diluted[tax]) {
    const units = cf.facts[tax]?.[concept]?.units;
    if (!units) continue;
    const uk = unitKey(units, "perShare", currency);
    if (!uk) continue;
    const groups = new Map<string, XbrlFact[]>();
    for (const f of units[uk]) if (typeof f.val === "number" && f.start) (groups.get(`${f.start}|${f.end}`) ?? groups.set(`${f.start}|${f.end}`, []).get(`${f.start}|${f.end}`)!).push(f);
    for (const arr of groups.values()) {
      arr.sort((a, b) => a.filed.localeCompare(b.filed));
      for (let i = 1; i < arr.length; i++) {
        const a = arr[i - 1], b = arr[i];
        if (a.filed === b.filed || !a.val || !b.val || Math.sign(a.val) !== Math.sign(b.val) || Math.abs(b.val) < 0.05) continue;
        const k = snapRatio(a.val / b.val);
        if (k) cands.push({ factor: k, first_new: b.filed });
      }
    }
  }
  const events: SplitEvent[] = [];
  for (const c of cands.sort((a, b) => a.first_new.localeCompare(b.first_new))) {
    const e = events.find((x) => x.factor === c.factor && Math.abs(days(x.effective_before, c.first_new)) < 400);
    if (e) e.evidence++;
    else events.push({ factor: c.factor, effective_before: c.first_new, evidence: 1 });
  }
  return events.filter((e) => e.evidence >= 2);
}

/** Facteur cumulé des splits postérieurs à une date de dépôt (BPA ÷ facteur, nombre d'actions × facteur). */
const splitFactor = (splits: SplitEvent[], filed: string | undefined) =>
  filed ? splits.filter((e) => filed < e.effective_before).reduce((p, e) => p * e.factor, 1) : 1;

export function extractFundamentals(cf: CompanyFacts, maxYears = 11): Fundamentals | null {
  const tax = pickTaxonomy(cf);
  if (!tax) return null;
  const currency = reportingCurrency(cf, tax);
  const flowKeys = ["revenue", "operating_income", "pretax_income", "income_tax", "net_income", "eps_diluted", "cfo", "capex", "dividends", "buybacks", "shares_diluted"];
  const stockKeys = ["equity", "cash", "debt_total", "debt_noncurrent", "debt_current"];
  const used: Record<string, Set<string>> = {};
  const splits = detectSplits(cf, tax, currency);
  const annual: Record<string, Map<string, Point>> = {};
  for (const k of flowKeys) annual[k] = new Map([...collect(cf, tax, k, currency, isAnnualDuration).values()].map((p) => [p.end, p]));
  // Exercices = fins de période annuelles du CA ou, à défaut, du résultat net.
  const ends = [...new Set([...annual.revenue.keys(), ...annual.net_income.keys()])].sort().slice(-maxYears);
  const instants: Record<string, Map<string, Point>> = {};
  for (const k of stockKeys) instants[k] = collect(cf, tax, k, currency, (f) => !f.start && (ANNUAL_FORMS.has(f.form) || QUARTER_FORMS.has(f.form)));
  const near = (m: Map<string, Point>, end: string) => { for (const [e, p] of m) if (Math.abs(days(e, end)) <= 7) return p; return undefined; };
  const v = (p: Point | undefined, key: string) => { if (!p) return null; (used[key] ??= new Set()).add(p.concept); return p.val; };

  const rows: AnnualRow[] = ends.map((end) => {
    const g = (k: string) => v(near(annual[k], end), k);
    const s = (k: string) => v(near(instants[k], end), k);
    const cfo = g("cfo"), capex = g("capex");
    const epsP = near(annual.eps_diluted, end), shP = near(annual.shares_diluted, end);
    const eps = g("eps_diluted"), sh = g("shares_diluted");
    let debt = s("debt_total");
    if (debt === null) { const nc = s("debt_noncurrent"), c = s("debt_current"); debt = nc === null && c === null ? null : (nc ?? 0) + (c ?? 0); }
    const src = near(annual.revenue, end) ?? near(annual.net_income, end);
    return {
      fy_end: end, revenue: g("revenue"), operating_income: g("operating_income"), pretax_income: g("pretax_income"), income_tax: g("income_tax"),
      net_income: g("net_income"), eps_diluted: eps === null ? null : eps / splitFactor(splits, epsP?.filed), cfo, capex, fcf: cfo !== null && capex !== null ? cfo - Math.abs(capex) : null,
      dividends: g("dividends"), buybacks: g("buybacks"), shares_diluted: sh === null ? null : sh * splitFactor(splits, shP?.filed),
      equity: s("equity"), cash: s("cash"), debt, filed: src?.filed ?? null, accn: src?.accn ?? null,
    };
  });

  // Trimestres (3 mois) : CA, RN, BPA ; T4 déduit = exercice − 3 trimestres (BPA non déduit).
  const q3m = (f: XbrlFact) => !!f.start && (QUARTER_FORMS.has(f.form) || ANNUAL_FORMS.has(f.form)) && days(f.start, f.end) >= 80 && days(f.start, f.end) <= 100;
  const qm: Record<string, Map<string, Point>> = {};
  for (const k of ["revenue", "net_income", "eps_diluted"]) qm[k] = new Map([...collect(cf, tax, k, currency, q3m).values()].map((p) => [p.end, p]));
  const qEnds = new Set([...qm.revenue.keys(), ...qm.net_income.keys()]);
  const derived = new Set<string>();
  for (const end of ends) {
    if (qEnds.has(end)) continue;
    const fy = near(annual.revenue, end) ?? near(annual.net_income, end);
    if (!fy?.start) continue;
    const inside = [...qEnds].filter((e) => days(fy.start!, e) > 20 && days(e, end) > 20);
    if (inside.length !== 3) continue;
    for (const k of ["revenue", "net_income"]) {
      const a = near(annual[k], end); const parts = inside.map((e) => qm[k].get(e)?.val);
      if (a && parts.every((x) => typeof x === "number")) qm[k].set(end, { ...a, val: a.val - (parts as number[]).reduce((s, x) => s + x, 0) });
    }
    qEnds.add(end); derived.add(end);
  }
  const quarters = [...qEnds].sort().slice(-8).map((end) => ({
    end, revenue: qm.revenue.get(end)?.val ?? null, net_income: qm.net_income.get(end)?.val ?? null,
    eps_diluted: derived.has(end) || !qm.eps_diluted.get(end) ? null : qm.eps_diluted.get(end)!.val / splitFactor(splits, qm.eps_diluted.get(end)!.filed), derived_q4: derived.has(end),
  }));

  // TTM = dernier exercice + cumul de l'exercice en cours − cumul équivalent de l'exercice précédent.
  let ttm: Fundamentals["ttm"] = null;
  const last = rows.at(-1);
  if (last) {
    const ytdAll = (k: string) => collect(cf, tax, k, currency, (f) => !!f.start && QUARTER_FORMS.has(f.form) && days(f.start, f.end) >= 80 && days(f.start, f.end) < 330);
    const t: Record<string, number | null> = {};
    let asOf = last.fy_end, basis: "FY" | "FY+YTD" = "FY";
    const keys = ["revenue", "operating_income", "net_income", "cfo", "capex"] as const;
    const latestYtd = [...ytdAll("revenue").values(), ...ytdAll("net_income").values()].filter((p) => p.end > last.fy_end && days(last.fy_end, p.start!) < 20).sort((a, b) => b.end.localeCompare(a.end))[0];
    for (const k of keys) {
      const fy = (last as unknown as Record<string, number | null>)[k];
      t[k] = fy;
      if (!latestYtd || fy === null) continue;
      const all = ytdAll(k);
      const cur = [...all.values()].find((p) => p.end === latestYtd.end && Math.abs(days(p.start!, latestYtd.start!)) < 20);
      const len = cur ? days(cur.start!, cur.end) : 0;
      const prev = cur && [...all.values()].find((p) => Math.abs(days(p.end, cur.end) - 365) < 15 && Math.abs(days(p.start!, p.end) - len) < 15);
      t[k] = cur && prev ? fy + cur.val - prev.val : null;
    }
    if (latestYtd && keys.some((k) => t[k] !== null)) { asOf = latestYtd.end; basis = "FY+YTD"; }
    else for (const k of keys) t[k] = (last as unknown as Record<string, number | null>)[k];
    ttm = { as_of: asOf, basis, revenue: t.revenue, operating_income: t.operating_income, net_income: t.net_income, cfo: t.cfo, capex: t.capex,
      fcf: t.cfo !== null && t.capex !== null ? t.cfo - Math.abs(t.capex) : null };
  }

  return {
    taxonomy: tax, currency, entity_name: cf.entityName, annual: rows, quarters, ttm,
    concepts_used: Object.fromEntries(Object.entries(used).map(([k, s]) => [k, [...s]])), splits,
    last_filed: rows.map((r) => r.filed).filter(Boolean).sort().at(-1) ?? null,
  };
}

const cagr = (a: number | null | undefined, b: number | null | undefined, years: number) =>
  a && b && a > 0 && b > 0 && years > 0 ? (b / a) ** (1 / years) - 1 : null;
const avg = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x !== null && Number.isFinite(x)); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
const div = (a: number | null, b: number | null) => (a !== null && b !== null && b !== 0 ? a / b : null);

export interface Metrics {
  years: number; fy_end: string | null; currency: string | null; is_financial: boolean;
  revenue_latest: number | null; revenue_cagr_3y: number | null; revenue_cagr_5y: number | null; revenue_up_years_5: number | null;
  eps_cagr_5y: number | null; net_income_cagr_5y: number | null;
  op_margin: number | null; op_margin_avg_5y: number | null; op_margin_change_5y: number | null;
  net_margin: number | null; fcf_margin: number | null; fcf_conversion_5y: number | null;
  roic: number | null; roic_avg_5y: number | null; roe: number | null; roe_avg_5y: number | null;
  net_debt: number | null; net_debt_to_fcf: number | null; share_cagr_5y: number | null;
  shareholder_yield_base: number | null;      // dividendes + rachats du dernier exercice (à diviser par la capitalisation)
  ttm: Fundamentals["ttm"];
  latest_quarter: { end: string; revenue_yoy: number | null; net_income_yoy: number | null } | null;
}

export function computeMetrics(f: Fundamentals, isFinancial: boolean): Metrics {
  const a = f.annual, n = a.length, L = a[n - 1];
  const back = (k: number) => (n - 1 - k >= 0 ? a[n - 1 - k] : undefined);
  const yrs = (k: number) => { const b = back(k); return b && L ? Math.round(days(b.fy_end, L.fy_end) / 365.25) : 0; };
  const last5 = a.slice(-5);
  const opm = (r: AnnualRow) => div(r.operating_income, r.revenue);
  const taxRate = (r: AnnualRow) => { const t = div(r.income_tax, r.pretax_income); return t === null ? 0.21 : Math.min(0.35, Math.max(0, t)); };
  // Capital employé brut (capitaux propres + dette, trésorerie non déduite) : une trésorerie proche de la somme
  // capitaux propres + dette rendait le dénominateur quasi nul et le ratio absurde (Fortinet : 518 %). Choix prudent :
  // le ROIC des sociétés très liquides est sous-estimé plutôt qu'explosé.
  const invested = (r: AnnualRow) => (r.equity !== null ? r.equity + (r.debt ?? 0) : null);
  const roic = (r: AnnualRow, prev?: AnnualRow) => {
    if (isFinancial || r.operating_income === null) return null;
    // Capitaux propres négatifs ou nuls (rachats massifs) : le ratio n'a pas de sens, on ne le calcule pas.
    if (r.equity === null || r.equity <= 0 || (prev && prev.equity !== null && prev.equity <= 0)) return null;
    const ic = avg([invested(r), prev ? invested(prev) : null]);
    // Capital employé inférieur à 5 % du CA : base trop étroite pour un ratio interprétable.
    if (!ic || ic <= 0 || (r.revenue !== null && ic < 0.05 * r.revenue)) return null;
    return (r.operating_income * (1 - taxRate(r))) / ic;
  };
  const roe = (r: AnnualRow, prev?: AnnualRow) => {
    if (r.equity === null || r.equity <= 0 || (prev && prev.equity !== null && prev.equity <= 0)) return null;
    const e = avg([r.equity, prev?.equity ?? null]); return e && e > 0 && r.net_income !== null ? r.net_income / e : null;
  };
  const pairs = a.map((r, i) => [r, a[i - 1]] as const).slice(-5);
  let up = 0, cmp = 0;
  for (let i = Math.max(1, n - 5); i < n; i++) if (a[i].revenue !== null && a[i - 1].revenue !== null) { cmp++; if (a[i].revenue! > a[i - 1].revenue!) up++; }
  const sumFcf = last5.every((r) => r.fcf !== null) ? last5.reduce((s, r) => s + r.fcf!, 0) : null;
  const sumNi = last5.every((r) => r.net_income !== null) ? last5.reduce((s, r) => s + r.net_income!, 0) : null;
  const q = f.quarters.at(-1);
  const qPrev = q && f.quarters.find((x) => Math.abs(days(x.end, q.end) - 365) < 15);
  const yoy = (c: number | null | undefined, p: number | null | undefined) => (c != null && p != null && p > 0 ? c / p - 1 : null);
  return {
    years: n, fy_end: L?.fy_end ?? null, currency: f.currency, is_financial: isFinancial,
    revenue_latest: L?.revenue ?? null,
    revenue_cagr_3y: n > 3 ? cagr(back(3)?.revenue, L.revenue, yrs(3)) : null,
    revenue_cagr_5y: n > 5 ? cagr(back(5)?.revenue, L.revenue, yrs(5)) : null,
    revenue_up_years_5: cmp ? up : null,
    eps_cagr_5y: n > 5 ? cagr(back(5)?.eps_diluted, L.eps_diluted, yrs(5)) : null,
    net_income_cagr_5y: n > 5 ? cagr(back(5)?.net_income, L.net_income, yrs(5)) : null,
    op_margin: L && !isFinancial ? opm(L) : null,
    op_margin_avg_5y: isFinancial ? null : avg(last5.map(opm)),
    op_margin_change_5y: !isFinancial && n > 5 && opm(L) !== null && opm(back(5)!) !== null ? opm(L)! - opm(back(5)!)! : null,
    net_margin: L ? div(L.net_income, L.revenue) : null,
    fcf_margin: L && !isFinancial ? div(L.fcf, L.revenue) : null,
    fcf_conversion_5y: !isFinancial && sumNi && sumNi > 0 && sumFcf !== null ? sumFcf / sumNi : null,
    roic: L ? roic(L, back(1)) : null,
    roic_avg_5y: avg(pairs.map(([r, p]) => roic(r, p))),
    roe: L ? roe(L, back(1)) : null,
    roe_avg_5y: avg(pairs.map(([r, p]) => roe(r, p))),
    net_debt: L && !isFinancial && L.debt !== null && L.cash !== null ? L.debt - L.cash : null,
    net_debt_to_fcf: L && !isFinancial && L.debt !== null && L.cash !== null && L.fcf && L.fcf > 0 ? (L.debt - L.cash) / L.fcf : null,
    share_cagr_5y: n > 5 ? (back(5)?.shares_diluted && L.shares_diluted ? (L.shares_diluted / back(5)!.shares_diluted!) ** (1 / yrs(5)) - 1 : null) : null,
    shareholder_yield_base: L && (L.dividends !== null || L.buybacks !== null) ? Math.abs(L.dividends ?? 0) + Math.abs(L.buybacks ?? 0) : null,
    ttm: f.ttm,
    latest_quarter: q ? { end: q.end, revenue_yoy: yoy(q.revenue, qPrev?.revenue), net_income_yoy: yoy(q.net_income, qPrev?.net_income) } : null,
  };
}

/** Codes SIC 6000-6399 : banques, crédit, courtage de titres, assureurs — bilans où ROIC et marge opérationnelle ne sont pas pertinents.
 *  Les courtiers d'assurance (64xx), l'immobilier (65xx) et les holdings/REIT (67xx) restent analysés comme des entreprises industrielles. */
export const isFinancialSic = (sic: string | number | null | undefined) => { const n = Number(sic); return n >= 6000 && n <= 6399; };
