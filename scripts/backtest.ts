/**
 * Backtest des portefeuilles clones 13F (GitHub Actions). Protocole : docs/BACKTEST_PROTOCOL.md (figé avant les résultats).
 * Étapes : 13F historiques (SEC) → carnets par gérant à chaque date de formation → OpenFIGI → cours Yahoo
 *  → validation des correspondances par le cours implicite → score de tri reconstitué à date → simulation → statistiques.
 * Cache disque dans .bt/ (conservé entre exécutions par actions/cache). Sorties : docs/backtest/results.json et REPORT.md.
 * Usage : SEC_USER_AGENT=… OPENFIGI_API_KEY=… CLOUDFLARE_API_TOKEN=… npx tsx scripts/backtest.ts [--limit-filers=N]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createSecClient } from "../src/sec/client.ts";
import { padCik } from "../src/sec/submissions.ts";
import { parseCover, parseInfoTable, valueUnitFor } from "../src/sec/form13f.ts";
import { aggregate, resolveActiveFilings, type HoldingRec, type Position } from "../src/portfolio.ts";
import { computeConviction, summarize, type ConvictionSummary } from "../src/conviction.ts";
import { interpretFigi, tickerIndex, type FigiResult } from "../src/openfigi.ts";
import { extractFundamentals, computeMetrics, isFinancialSic, type CompanyFacts, type Metrics } from "../src/sec/xbrl.ts";
import { d1, log, sleep, chunks } from "./lib.ts";
import {
  type Series, idxAtOrBefore, unadjustedClose, splitProduct, quarterEnds, formationDate, simulate, perfStats, excessStats,
  spearman, mean, tstat, totalReturn,
} from "../src/backtest.ts";

const LIMIT = Number(process.argv.find((a: string) => a.startsWith("--limit-filers="))?.split("=")[1] ?? 0);
const C = ".bt";
for (const d of ["", "/sub", "/f", "/p", "/m"]) mkdirSync(C + d, { recursive: true });
const readJ = <T,>(p: string): T | null => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) as T : null);
const writeJ = (p: string, v: unknown) => writeFileSync(p, JSON.stringify(v));
const sec = createSecClient({ userAgent: process.env.SEC_USER_AGENT ?? "", minIntervalMs: 150 });
const START_FILED = "2013-05-20"; // 13F en XML obligatoires à partir de cette date
const MIN_W = 0.01, COST_BPS = 10, TOL = 0.15;
const problems: string[] = [];
const t0 = Date.now();
const stamp = (m: string) => console.log(`[${((Date.now() - t0) / 60000).toFixed(1)} min] ${m}`);

/* ---------- 1. Déclarants ---------- */
const filers: { cik: string; investor_id: string; name: string }[] = readJ(`${C}/filers.json`) ?? d1(`SELECT f.cik, f.investor_id, i.display_name AS name FROM investor_filers f JOIN investors i ON i.id = f.investor_id WHERE i.in_universe = 1 ORDER BY f.investor_id, f.cik`);
writeJ(`${C}/filers.json`, filers);
const useFilers = LIMIT ? filers.slice(0, LIMIT) : filers;
stamp(`${useFilers.length} déclarants (${new Set(useFilers.map((f) => f.investor_id)).size} gérants)`);

/* ---------- 2. Liste des 13F (toutes les pages de submissions) ---------- */
interface FilingMeta { acc: string; cik: string; investor_id: string; form: string; filed: string; period: string }
const allFilings: FilingMeta[] = [];
const cols = (r: any) => { const out: any[] = []; for (let i = 0; i < (r.accessionNumber?.length ?? 0); i++) out.push({ acc: r.accessionNumber[i], form: r.form[i], filed: r.filingDate[i], period: r.reportDate?.[i] }); return out; };
for (const f of useFilers) {
  const cik = padCik(f.cik);
  const p = `${C}/sub/${cik}.json`;
  let rows: any[] | null = readJ(p);
  if (!rows) {
    try {
      const j: any = await sec.getJson(`https://data.sec.gov/submissions/CIK${cik}.json`);
      rows = cols(j.filings.recent);
      for (const fl of j.filings.files ?? []) if ((fl.filingTo ?? "9999") >= START_FILED) rows.push(...cols(await sec.getJson(`https://data.sec.gov/submissions/${fl.name}`)));
      writeJ(p, rows);
    } catch (e) { problems.push(`${f.investor_id} (${cik}) submissions : ${(e as Error).message}`); continue; }
  }
  for (const r of rows!) if ((r.form === "13F-HR" || r.form === "13F-HR/A") && r.filed >= START_FILED && r.period) allFilings.push({ acc: r.acc, cik, investor_id: f.investor_id, form: r.form, filed: r.filed, period: r.period });
}
stamp(`${allFilings.length} dépôts 13F-HR / 13F-HR/A depuis ${START_FILED}`);

/* ---------- 3. Contenu des dépôts (cache par accession) ---------- */
interface FilingData { amendment_type: string | null; rows: [string, number | null, number | null, string | null, string | null][]; error?: string }
const fdata = new Map<string, FilingData>();
let fetched = 0;
for (const f of allFilings) {
  const p = `${C}/f/${f.acc}.json`;
  let d = readJ<FilingData>(p);
  if (!d) {
    const base = `https://www.sec.gov/Archives/edgar/data/${Number(f.cik)}/${f.acc.replace(/-/g, "")}`;
    try {
      const idx = await sec.getJson<{ directory: { item: { name: string; size?: string }[] } }>(`${base}/index.json`);
      const xmls = idx.directory.item.map((i) => i.name).filter((n) => n.toLowerCase().endsWith(".xml"));
      const primary = xmls.find((n) => n.toLowerCase() === "primary_doc.xml");
      let tables = xmls.filter((n) => n !== primary);
      if (tables.length > 1) tables = tables.filter((n) => /info/i.test(n));
      let amendment_type: string | null = null;
      if (f.form === "13F-HR/A") {
        if (!primary) throw new Error("page de garde XML absente");
        amendment_type = parseCover(await sec.getText(`${base}/${primary}`)).amendment_type;
      }
      if (tables.length !== 1) {
        // Amendement sans table (simple correction de page de garde) : aucune ligne.
        if (f.form === "13F-HR/A" && tables.length === 0) d = { amendment_type, rows: [] };
        else throw new Error(`tables XML : ${xmls.join(", ") || "aucune"}`);
      } else {
        const unit = valueUnitFor(f.filed);
        const hs = parseInfoTable(await sec.getText(`${base}/${tables[0]}`));
        d = { amendment_type, rows: hs.map((h) => [h.cusip, h.value_reported === null ? null : unit === "USD" ? h.value_reported : h.value_reported * 1000, h.shares_or_principal, h.share_type, h.put_call]) };
      }
    } catch (e) { d = { amendment_type: null, rows: [], error: (e as Error).message }; }
    writeJ(p, d);
    if (++fetched % 200 === 0) stamp(`${fetched} dépôts téléchargés`);
  }
  if (d.error) problems.push(`${f.investor_id} ${f.acc} (${f.period}) : ${d.error}`);
  fdata.set(f.acc, d);
}
stamp(`contenu des dépôts : ${fetched} téléchargés, ${allFilings.length - fetched} en cache`);

/* ---------- 4. Calendrier et carnets à chaque date de formation ---------- */
const UA = { "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36" };
async function yahoo(ticker: string): Promise<Series | null> {
  const p = `${C}/p/${ticker}.json`;
  const c = readJ<Series & { none?: boolean; at?: string }>(p);
  const today = new Date().toISOString().slice(0, 10);
  if (c && c.at === today) return c.none ? null : c;
  const url = `https://query2.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?period1=1356998400&period2=${Math.floor(Date.now() / 1000)}&interval=1d&events=div%7Csplit&includeAdjustedClose=true`;
  for (let attempt = 1; attempt <= 5; attempt++) {
    let r: Response;
    try { r = await fetch(url, { headers: UA }); } catch (e) { if (attempt === 1) console.log(`Yahoo ${ticker} : ${(e as Error).message}`); await sleep(2000 * attempt); continue; }
    await sleep(350);
    if (!r.ok && attempt === 1) console.log(`Yahoo ${ticker} : HTTP ${r.status} ${(await r.clone().text()).slice(0, 160)}`);
    if (r.status === 429 || r.status >= 500) { await sleep(5000 * attempt); continue; }
    if (r.status === 404) { writeJ(p, { none: true, at: today }); return null; }
    if (!r.ok) { problems.push(`Yahoo ${ticker} : HTTP ${r.status}`); return null; }
    const j: any = await r.json();
    const res = j?.chart?.result?.[0];
    if (!res?.timestamp) { writeJ(p, { none: true, at: today }); return null; }
    const q = res.indicators.quote[0], a = res.indicators.adjclose?.[0]?.adjclose ?? q.close;
    const s: Series = { d: [], c: [], a: [], splits: [] };
    res.timestamp.forEach((ts: number, i: number) => {
      if (q.close[i] == null || a[i] == null || !(q.close[i] > 0)) return;
      const d = new Date((ts + (res.meta?.gmtoffset ?? 0)) * 1000).toISOString().slice(0, 10);
      if (s.d.length && s.d[s.d.length - 1] >= d) return;
      s.d.push(d); s.c.push(q.close[i]); s.a.push(a[i]);
    });
    for (const sp of Object.values<any>(res.events?.splits ?? {})) if (sp.numerator > 0 && sp.denominator > 0) s.splits.push({ date: new Date(sp.date * 1000).toISOString().slice(0, 10), f: sp.numerator / sp.denominator });
    s.splits.sort((x, y) => x.date.localeCompare(y.date));
    if (!s.d.length) { writeJ(p, { none: true, at: today }); return null; }
    writeJ(p, { ...s, at: today });
    return s;
  }
  problems.push(`Yahoo ${ticker} : échec après 5 tentatives`);
  return null;
}
const px = new Map<string, Series>();
for (const b of ["SPY", "QQQ"]) { const s = await yahoo(b); if (!s) throw new Error(`Cours ${b} indisponibles : arrêt (Yahoo inaccessible ?)`); px.set(b, s); }
const calendar = px.get("SPY")!.d;
const lastDay = calendar[calendar.length - 1];
const periods = quarterEnds("2013-06-30", lastDay).filter((p) => { const t = formationDate(calendar, p); return t && t < lastDay; });
const T = periods.map((p) => formationDate(calendar, p)!);
stamp(`${periods.length} dates de formation : ${T[0]} → ${T[T.length - 1]} (dernier cours ${lastDay})`);

type Issuer = { w: number; value: number; rank: number; cusip: string; classValue: Map<string, number>; implied: number[] };
interface Book { investor_id: string; name: string; positions: Position[]; issuers: Map<string, Issuer> }
const nameOf = new Map(filers.map((f) => [f.investor_id, f.name]));
function bookAt(investor_id: string, period: string, before: string): Book | null {
  // Tous les déclarants du gérant ; si deux déposent pour la même période, on garde le plus gros portefeuille.
  const cand = allFilings.filter((f) => f.investor_id === investor_id && f.period === period && f.filed < before);
  let best: Book | null = null, bestTotal = -1;
  for (const cik of new Set(cand.map((f) => f.cik))) {
    const fs = cand.filter((f) => f.cik === cik);
    const { active } = resolveActiveFilings(fs.map((f) => ({ accession_number: f.acc, form_type: f.form, filing_date: f.filed, report_period: f.period, amendment_type: fdata.get(f.acc)?.amendment_type ?? null, parse_status: fdata.get(f.acc)?.error ? "error" : "parsed" })));
    const hs: HoldingRec[] = active.flatMap((acc) => (fdata.get(acc)?.rows ?? []).map((r) => ({ filing_id: acc, cusip: r[0], issuer_name: "", class_title: null, value_reported: r[1], value_unit: "USD" as const, shares_or_principal: r[2], share_type: r[3], put_call: r[4] })));
    if (!hs.length) continue;
    const ag = aggregate(hs);
    if (ag.equity_total_usd <= bestTotal) continue;
    bestTotal = ag.equity_total_usd;
    const issuers = new Map<string, Issuer>();
    const eq = ag.positions.filter((p) => !p.put_call && p.share_type !== "PRN");
    eq.forEach((p, i) => {
      const k = p.cusip.slice(0, 6);
      const e: Issuer = issuers.get(k) ?? { w: 0, value: 0, rank: i + 1, cusip: p.cusip, classValue: new Map(), implied: [] };
      e.w += p.weight ?? 0; e.value += p.value_usd ?? 0; e.rank = Math.min(e.rank, i + 1);
      e.classValue.set(p.cusip, (e.classValue.get(p.cusip) ?? 0) + (p.value_usd ?? 0));
      issuers.set(k, e);
    });
    // Rang par émetteur (classes réunies), puis classe principale = plus grosse valeur.
    [...issuers.values()].sort((a, b) => b.w - a.w).forEach((e, i) => { e.rank = i + 1; e.cusip = [...e.classValue].sort((a, b) => b[1] - a[1])[0][0]; });
    best = { investor_id, name: nameOf.get(investor_id) ?? investor_id, positions: ag.positions, issuers };
  }
  return best;
}
const investors = [...new Set(useFilers.map((f) => f.investor_id))];
const books: Book[][] = [], prevBooks: (Book | null)[][] = [];
periods.forEach((p, k) => {
  books.push(investors.map((i) => bookAt(i, p, T[k])).filter((b): b is Book => !!b));
  prevBooks.push(investors.map((i) => (k > 0 ? bookAt(i, periods[k - 1], T[k]) : null)));
});
stamp(`gérants présents par trimestre : min ${Math.min(...books.map((b) => b.length))}, max ${Math.max(...books.map((b) => b.length))}`);

/* ---------- 5. Univers et stratégies (avant couverture) ---------- */
interface Agg { key: string; holders: number; cusipValue: Map<string, number>; bestRank: number; inBest1: boolean; inBest3: boolean }
const aggs: Map<string, Agg>[] = books.map((bs) => {
  const m = new Map<string, Agg>();
  for (const b of bs) for (const [k, e] of b.issuers) {
    const a = m.get(k) ?? { key: k, holders: 0, cusipValue: new Map(), bestRank: 1e9, inBest1: false, inBest3: false };
    if (e.w >= MIN_W) a.holders++;
    for (const [c, v] of e.classValue) a.cusipValue.set(c, (a.cusipValue.get(c) ?? 0) + v);
    a.bestRank = Math.min(a.bestRank, e.rank);
    if (e.rank === 1) a.inBest1 = true;
    if (e.rank <= 3) a.inBest3 = true;
    m.set(k, a);
  }
  return m;
});
const repCusip = (a: Agg) => [...a.cusipValue].sort((x, y) => y[1] - x[1])[0][0];
const universeKeys = aggs.map((m) => [...m.values()].filter((a) => a.holders >= 1).map((a) => a.key));

/* ---------- 6. CUSIP → ticker (OpenFIGI) ---------- */
const figiCache: Record<string, string | null> = readJ(`${C}/figi.json`) ?? {};
const needCusips = [...new Set(aggs.flatMap((m, k) => universeKeys[k].map((key) => repCusip(m.get(key)!))))];
const toMap = needCusips.filter((c) => !(c in figiCache));
const key = process.env.OPENFIGI_API_KEY?.trim();
async function figi(jobs: object[]): Promise<FigiResult[] | null> {
  for (let attempt = 1; attempt <= 4; attempt++) {
    const r = await fetch("https://api.openfigi.com/v3/mapping", { method: "POST", headers: { "Content-Type": "application/json", ...(key ? { "X-OPENFIGI-APIKEY": key } : {}) }, body: JSON.stringify(jobs) });
    await sleep(key ? 300 : 2600);
    if (r.status === 429) { await sleep(60_000); continue; }
    if (!r.ok) { problems.push(`OpenFIGI ${r.status}`); return null; }
    return (await r.json()) as FigiResult[];
  }
  return null;
}
for (const c of chunks(toMap, key ? 100 : 10)) {
  const res = await figi(c.map((cusip) => ({ idType: "ID_CUSIP", idValue: cusip, exchCode: "US" })));
  c.forEach((cusip, i) => { if (res) { const m = interpretFigi(cusip, res[i]); if (m.map_status !== "error") figiCache[cusip] = m.ticker; } });
}
const retry = toMap.filter((c) => !figiCache[c]);
for (const c of chunks(retry, key ? 100 : 10)) {
  const res = await figi(c.map((cusip) => ({ idType: /^[A-Z]/.test(cusip) ? "ID_CINS" : "ID_CUSIP", idValue: cusip })));
  c.forEach((cusip, i) => { if (res) { const m = interpretFigi(cusip, res[i], true); if (m.map_status === "mapped") figiCache[cusip] = m.ticker; else if (!(cusip in figiCache) && m.map_status !== "error") figiCache[cusip] = null; } });
}
writeJ(`${C}/figi.json`, figiCache);
stamp(`OpenFIGI : ${needCusips.length} CUSIP, ${needCusips.filter((c) => figiCache[c]).length} avec ticker`);

/* ---------- 7. Cours et validation par le cours implicite ---------- */
const tickers = [...new Set(needCusips.map((c) => figiCache[c]).filter((t): t is string => !!t))];
let n = 0;
for (const t of tickers) { const s = await yahoo(t); if (s) px.set(t, s); if (++n % 250 === 0) stamp(`cours : ${n}/${tickers.length}`); }
stamp(`cours : ${[...px.keys()].length - 2}/${tickers.length} tickers avec historique`);

const median = (x: number[]) => { const s = [...x].sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : NaN; };
type Cov = { ticker: string | null; status: "ok" | "no_ticker" | "no_price" | "mismatch" | "no_implied"; ratio?: number };
const coverage: Map<string, Cov>[] = aggs.map((m, k) => {
  const out = new Map<string, Cov>();
  for (const key of universeKeys[k]) {
    const a = m.get(key)!, cusip = repCusip(a), t = figiCache[cusip] ?? null;
    if (!t) { out.set(key, { ticker: null, status: "no_ticker" }); continue; }
    const s = px.get(t);
    if (!s || idxAtOrBefore(s, T[k]) < 0 || s.d[0] > periods[k]) { out.set(key, { ticker: t, status: "no_price" }); continue; }
    // Cours implicites de la classe principale uniquement (valeur / actions déclarées par chaque gérant).
    const imp: number[] = [];
    for (const b of books[k]) for (const p of b.positions) if (p.cusip === cusip && !p.put_call && p.share_type === "SH" && p.shares && p.value_usd) imp.push(p.value_usd / p.shares);
    const u = unadjustedClose(s, periods[k]);
    if (!imp.length || !u) { out.set(key, { ticker: t, status: "no_implied" }); continue; }
    const ratio = median(imp) / u;
    out.set(key, { ticker: t, status: Math.abs(ratio - 1) <= TOL ? "ok" : "mismatch", ratio });
  }
  return out;
});
const covered = (k: number, key: string) => coverage[k].get(key)?.status === "ok";

/* ---------- 8. Score de tri reconstitué à date ---------- */
const secTickers = tickerIndex(await sec.getJson<any>("https://www.sec.gov/files/company_tickers.json"));
// Conviction à date (mêmes règles que le desk).
const convAt: Map<string, ConvictionSummary>[] = periods.map((p, k) => {
  const bm = new Map<string, { name: string; cur: Position[]; prev: Position[] | null }>();
  books[k].forEach((b) => bm.set(b.investor_id, { name: b.name, cur: b.positions, prev: prevBooks[k].find((x) => x?.investor_id === b.investor_id)?.positions ?? null }));
  const cv = computeConviction(bm, (c) => c.slice(0, 6), p, k > 0 ? periods[k - 1] : null, MIN_W);
  return new Map([...cv].map(([key, c]) => [key, summarize(c)]));
});
// CIK des titres couverts de l'univers, et dates de formation où chaque CIK est requis.
const need = new Map<string, Set<number>>();
universeKeys.forEach((keys, k) => keys.forEach((key) => { if (!covered(k, key)) return; const cik = secTickers.get(coverage[k].get(key)!.ticker!)?.cik; if (cik) (need.get(cik) ?? need.set(cik, new Set()).get(cik)!).add(k); }));
stamp(`score : ${need.size} sociétés avec CIK à reconstituer`);

type MetricsAt = Record<string, { m: Metrics; fin: boolean; det: number; shares: number | null; filed: string | null } | null>;
const MV = "m2";
function filterFacts(cf: CompanyFacts, before: string): CompanyFacts {
  const facts: CompanyFacts["facts"] = {};
  for (const [tax, cs] of Object.entries(cf.facts ?? {})) {
    const o: any = (facts[tax] = {});
    for (const [c, v] of Object.entries(cs)) { const units: any = {}; for (const [u, arr] of Object.entries(v.units)) { const f = arr.filter((x) => x.filed < before); if (f.length) units[u] = f; } if (Object.keys(units).length) o[c] = { label: v.label, units }; }
  }
  return { ...cf, facts };
}
const metricsAt = new Map<string, MetricsAt>();
let done = 0;
for (const [cik, ks] of need) {
  const p = `${C}/m/${cik}.json`;
  const cached = readJ<{ v: string; at: MetricsAt }>(p);
  const at: MetricsAt = cached?.v === MV ? cached.at : {};
  const missing = [...ks].filter((k) => !(T[k] in at));
  if (missing.length) {
    try {
      const sub: any = await sec.getJson(`https://data.sec.gov/submissions/CIK${cik}.json`);
      const fin = isFinancialSic(sub.sic);
      const cf = await sec.getJson<CompanyFacts>(`https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`);
      for (const k of missing) {
        const f = extractFundamentals(filterFacts(cf, T[k]));
        if (!f || !f.annual.length) { at[T[k]] = null; continue; }
        const L = f.annual[f.annual.length - 1];
        const det = f.splits.filter((e) => L.filed && L.filed < e.effective_before).reduce((x, e) => x * e.factor, 1);
        at[T[k]] = { m: computeMetrics(f, fin), fin, det, shares: L.shares_diluted, filed: L.filed };
      }
    } catch (e) { for (const k of missing) at[T[k]] = null; problems.push(`CIK ${cik} fondamentaux : ${(e as Error).message}`); }
    writeJ(p, { v: MV, at });
  }
  metricsAt.set(cik, at);
  if (++done % 100 === 0) stamp(`fondamentaux : ${done}/${need.size}`);
}

// Port fidèle de public/desk2.js (components / rankAll / scoreAll), poids par défaut.
const PILLARS: [string, number][] = [["quality", 30], ["growth", 20], ["safety", 15], ["conviction", 20], ["value", 15]];
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
interface Row { key: string; ticker: string; m: Metrics | null; fin: boolean; conv: ConvictionSummary | null; cap: number | null; pillars: Record<string, number | null>; score: number | null }
function components(r: Row) {
  const m: any = r.m ?? {}, c: any = r.conv ?? {};
  const t = m.ttm, okV = r.cap && m.currency === "USD" && t;
  const v = okV ? { fcf_yield: num(t.fcf) ? t.fcf / r.cap! : null, earnings_yield: num(t.net_income) ? t.net_income / r.cap! : null } : { fcf_yield: null, earnings_yield: null };
  const cap = (val: unknown, hi: number) => (num(val) ? Math.min(val, hi) : null);
  return {
    quality: [r.fin ? m.roe_avg_5y : m.roic_avg_5y, r.fin ? null : m.op_margin_avg_5y, r.fin ? null : cap(m.fcf_conversion_5y, 1.5)],
    growth: [m.revenue_cagr_5y, m.eps_cagr_5y, num(m.revenue_up_years_5) ? m.revenue_up_years_5 : null],
    safety: [r.fin ? null : (num(m.net_debt) && m.net_debt <= 0 ? -1 : num(m.net_debt_to_fcf) ? -m.net_debt_to_fcf : null), num(m.share_cagr_5y) ? -m.share_cagr_5y : null],
    conviction: [c.holders_n, c.avg_weight, c.top10_n, num(c.new_n) ? c.new_n + c.added_n - c.reduced_n - c.exited_n : null],
    value: [v.fcf_yield, v.earnings_yield],
  } as Record<string, (number | null | undefined)[]>;
}
function rankAll(rows: Row[]) {
  const comp = rows.map(components);
  const pctl: Record<number, Record<string, number[]>> = {};
  for (const [p] of PILLARS) {
    const nk = comp[0]?.[p].length ?? 0;
    for (let k = 0; k < nk; k++) {
      const vals = comp.map((c) => c[p][k]).filter(num).sort((a, b) => a - b);
      comp.forEach((c, i) => {
        const v = c[p][k];
        if (!num(v) || vals.length < 5) return;
        let lo = 0, hi = vals.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (vals[mid] < v) lo = mid + 1; else hi = mid; }
        let up = lo; while (up < vals.length && vals[up] === v) up++;
        ((pctl[i] ??= {})[p] ??= []).push((lo + up) / 2 / (vals.length - 1 || 1));
      });
    }
  }
  rows.forEach((r, i) => {
    for (const [p] of PILLARS) { const a = pctl[i]?.[p]; r.pillars[p] = a && a.length ? a.reduce((s, v) => s + v, 0) / a.length : null; }
    let s = 0, w = 0, cnt = 0;
    for (const [p, wt] of PILLARS) { const v = r.pillars[p]; if (num(v)) { s += v * wt; w += wt; cnt++; } }
    r.score = cnt >= 3 && w > 0 ? (s / w) * 100 : null;
  });
}
const scored: Row[][] = universeKeys.map((keys, k) => {
  const rows: Row[] = keys.filter((key) => covered(k, key)).map((key) => {
    const t = coverage[k].get(key)!.ticker!, cik = secTickers.get(t)?.cik, e = cik ? metricsAt.get(cik)?.[T[k]] ?? null : null;
    // Capitalisation à T = cours Yahoo (base d'actions actuelle) × actions diluées du dernier exercice publié, remises dans la base
    // du jour du dépôt (÷ splits détectés) puis dans la base actuelle (× splits Yahoo postérieurs au dépôt).
    let cap: number | null = null;
    if (e?.shares && e.filed && e.shares > 0) {
      const s = px.get(t)!, i = idxAtOrBefore(s, T[k]);
      cap = s.c[i] * (e.shares / e.det) * splitProduct(s, e.filed, "9999-12-31");
    }
    return { key, ticker: t, m: e?.m ?? null, fin: e?.fin ?? false, conv: convAt[k].get(key) ?? null, cap, pillars: {}, score: null };
  });
  rankAll(rows);
  return rows;
});
const scoredN = scored.map((r) => r.filter((x) => num(x.score)).length);
stamp(`titres notés par trimestre : min ${Math.min(...scoredN)}, médiane ${median(scoredN)}, max ${Math.max(...scoredN)}`);

/* ---------- 9. Portefeuilles ---------- */
const tick = (k: number, keys: string[]) => [...new Set(keys.filter((key) => covered(k, key)).map((key) => coverage[k].get(key)!.ticker!))];
const sel = (pred: (a: Agg) => boolean) => aggs.map((m) => [...m.values()].filter(pred).map((a) => a.key));
const targets: Record<string, string[][]> = {
  CONSENSUS3: sel((a) => a.holders >= 3),
  CONSENSUS2: sel((a) => a.holders >= 2),
  BEST1: sel((a) => a.inBest1),
  BEST3: sel((a) => a.inBest3),
  UNIVERSE: universeKeys,
};
const byScore = (k: number) => scored[k].filter((r) => num(r.score)).sort((a, b) => b.score! - a.score!);
const scoreSets: Record<string, string[][]> = {
  SCORE_TOP20: periods.map((_, k) => byScore(k).slice(0, 20).map((r) => r.ticker)),
  SCORE_BOTTOM20: periods.map((_, k) => { const r = byScore(k); return r.length >= 40 ? r.slice(-20).map((x) => x.ticker) : []; }),
  SCORE_UNIV: periods.map((_, k) => byScore(k).map((r) => r.ticker)),
};
const portfolios: Record<string, string[][]> = {};
const cov: Record<string, { target: number[]; held: number[] }> = {};
for (const [name, ks] of Object.entries(targets)) {
  portfolios[name] = ks.map((keys, k) => tick(k, keys));
  cov[name] = { target: ks.map((x) => x.length), held: portfolios[name].map((x) => x.length) };
}
Object.assign(portfolios, scoreSets);

/* ---------- 10. Simulation et statistiques ---------- */
const sims: Record<string, ReturnType<typeof simulate>> = {};
for (const [name, b] of Object.entries(portfolios)) sims[name] = simulate(calendar, T, b, px, COST_BPS);
for (const b of ["SPY", "QQQ"]) sims[b] = simulate(calendar, T, T.map(() => [b]), px, 0);
const pr = (name: string) => sims[name].periods.map((p) => p.ret);
const yearOf = (k: number) => Number(T[k].slice(0, 4));
const subsets: Record<string, number[]> = {
  "complet": T.map((_, k) => k),
  "2013-2019": T.map((_, k) => k).filter((k) => yearOf(k) <= 2019),
  "2020-2026": T.map((_, k) => k).filter((k) => yearOf(k) >= 2020),
};
const pick = <X,>(a: X[], ks: number[]) => ks.map((k) => a[k]);
const navSlice = (name: string, ks: number[]) => { const from = T[ks[0]], to = ks[ks.length - 1] + 1 < T.length ? T[ks[ks.length - 1] + 1] : lastDay; return sims[name].nav.filter((x) => x.d >= from && x.d <= to); };
const results: any = { generated_at: new Date().toISOString(), protocol: "docs/BACKTEST_PROTOCOL.md", formation_dates: T, periods, last_price: lastDay, managers_per_period: books.map((b) => b.length), strategies: {} };
for (const name of Object.keys(sims)) {
  const out: any = { holdings_per_period: sims[name].periods.map((p) => p.n), turnover_avg: mean(sims[name].periods.slice(1).map((p) => p.turnover)), by_subperiod: {} };
  if (cov[name]) { out.coverage_avg = mean(cov[name].held.map((h, k) => (cov[name].target[k] ? h / cov[name].target[k] : 1))); out.coverage_min = Math.min(...cov[name].held.map((h, k) => (cov[name].target[k] ? h / cov[name].target[k] : 1))); out.target_avg = mean(cov[name].target); }
  for (const [sp, ks] of Object.entries(subsets)) {
    const perf = perfStats(navSlice(name, ks));
    out.by_subperiod[sp] = { ...perf, vs_SPY: excessStats(pick(pr(name), ks), pick(pr("SPY"), ks)), vs_QQQ: excessStats(pick(pr(name), ks), pick(pr("QQQ"), ks)) };
  }
  results.strategies[name] = out;
}
// Apport du score : différences appariées et corrélation de rang par trimestre (score global et chaque pilier).
const valid = T.map((_, k) => k).filter((k) => scoreSets.SCORE_BOTTOM20[k].length > 0);
const ic: Record<string, number[]> = { score: [] };
for (const [p] of PILLARS) ic[p] = [];
for (const k of T.map((_, k) => k)) {
  const to = k + 1 < T.length ? T[k + 1] : lastDay;
  const rows = scored[k].map((r) => ({ r, ret: totalReturn(px.get(r.ticker)!, T[k], to) })).filter((x) => num(x.ret));
  const add = (name: string, f: (r: Row) => number | null) => { const xs = rows.filter((x) => num(f(x.r))); if (xs.length >= 20) ic[name].push(spearman(xs.map((x) => f(x.r)!), xs.map((x) => x.ret!))); };
  add("score", (r) => r.score);
  for (const [p] of PILLARS) add(p, (r) => r.pillars[p]);
}
results.score_test = {
  periods_with_bottom20: valid.length,
  top20_minus_univ: excessStats(pick(pr("SCORE_TOP20"), valid), pick(pr("SCORE_UNIV"), valid)),
  top20_minus_bottom20: excessStats(pick(pr("SCORE_TOP20"), valid), pick(pr("SCORE_BOTTOM20"), valid)),
  rank_ic: Object.fromEntries(Object.entries(ic).map(([k, v]) => [k, { n: v.length, mean: mean(v), t: tstat(v), positive: v.filter((x) => x > 0).length / v.length }])),
  scored_per_period: scoredN,
};
const covStatus: Record<string, number> = {};
coverage.forEach((m) => m.forEach((c) => { covStatus[c.status] = (covStatus[c.status] ?? 0) + 1; }));
results.coverage_status = covStatus;
results.mismatch_examples = coverage.flatMap((m, k) => [...m.values()].filter((c) => c.status === "mismatch").map((c) => `${periods[k]} ${c.ticker} ratio ${c.ratio?.toFixed(2)}`)).slice(0, 40);
results.holdings_last = Object.fromEntries(Object.entries(portfolios).map(([k, v]) => [k, v[v.length - 1]]));
results.problems = problems;

/* ---------- 11. Sorties ---------- */
mkdirSync("docs/backtest", { recursive: true });
writeFileSync("docs/backtest/results.json", JSON.stringify(results, null, 1));
const pc = (x: number) => (num(x) ? (x * 100).toFixed(1) + " %" : "n.d.");
const f2 = (x: number) => (num(x) ? x.toFixed(2) : "n.d.");
const lines: string[] = [`# Backtest 13F — résultats bruts`, ``, `Généré le ${results.generated_at} selon docs/BACKTEST_PROTOCOL.md. ${T.length} rééquilibrages, ${T[0]} → ${lastDay}. Gérants présents par trimestre : ${Math.min(...results.managers_per_period)} à ${Math.max(...results.managers_per_period)}.`, ``];
for (const sp of Object.keys(subsets)) {
  lines.push(`## Période : ${sp}`, ``, `| Stratégie | CAGR | Vol | Sharpe | Max DD | Excès moy./trim. vs SPY (t, % gagnants) | vs QQQ (t) | Titres moy. | Couverture |`, `|---|---|---|---|---|---|---|---|---|`);
  for (const [name, s] of Object.entries<any>(results.strategies)) {
    const b = s.by_subperiod[sp];
    lines.push(`| ${name} | ${pc(b.cagr)} | ${pc(b.vol)} | ${f2(b.sharpe)} | ${pc(b.maxdd)} | ${pc(b.vs_SPY.mean)} (t ${f2(b.vs_SPY.t)}, ${pc(b.vs_SPY.hit)}, n ${b.vs_SPY.n}) | ${pc(b.vs_QQQ.mean)} (t ${f2(b.vs_QQQ.t)}) | ${f2(mean(s.holdings_per_period))} | ${s.coverage_avg !== undefined ? pc(s.coverage_avg) + " (min " + pc(s.coverage_min) + ")" : "—"} |`);
  }
  lines.push(``);
}
const st = results.score_test;
lines.push(`## Apport du score`, ``, `Trimestres avec au moins 40 titres notés : ${st.periods_with_bottom20}.`, ``,
  `- TOP20 − univers noté : ${pc(st.top20_minus_univ.mean)} par trimestre (t ${f2(st.top20_minus_univ.t)}, ${pc(st.top20_minus_univ.hit)} gagnants, n ${st.top20_minus_univ.n})`,
  `- TOP20 − BOTTOM20 : ${pc(st.top20_minus_bottom20.mean)} par trimestre (t ${f2(st.top20_minus_bottom20.t)}, n ${st.top20_minus_bottom20.n})`, ``,
  `| Corrélation de rang (Spearman) avec le rendement du trimestre suivant | moyenne | t | % trimestres > 0 | n |`, `|---|---|---|---|---|`,
  ...Object.entries<any>(st.rank_ic).map(([k, v]) => `| ${k} | ${f2(v.mean)} | ${f2(v.t)} | ${pc(v.positive)} | ${v.n} |`), ``,
  `## Couverture`, ``, `Statuts (émetteur × trimestre) : ${Object.entries(covStatus).map(([k, v]) => `${k} ${v}`).join(", ")}.`, ``,
  `## Problèmes (${problems.length})`, ``, ...problems.slice(0, 60).map((p) => `- ${p}`));
writeFileSync("docs/backtest/REPORT.md", lines.join("\n") + "\n");
log(lines.join("\n"));
stamp("terminé");
