/**
 * Robot « marché » (GitHub Actions, chaque soir de bourse) : cours, capitalisation, actualités, calendrier de résultats.
 * Source : Finnhub, offre gratuite (60 appels/min, usage personnel). La clé reste dans les secrets GitHub ;
 * le site ne sert ces données que derrière son accès protégé.
 * Usage : FINNHUB_API_KEY=… CLOUDFLARE_API_TOKEN=… npx tsx scripts/sync-market.ts [--dry-run]
 */
import { createHash } from "node:crypto";
import { d1, d1File, q, log, sleep } from "./lib.ts";
import { finnhubSymbol } from "../src/openfigi.ts";
import { newsRelevant } from "../src/news.ts";

const DRY = process.argv.includes("--dry-run");
// --refetch-news : remplace les 30 derniers jours d'actualités (après un changement du filtre de pertinence).
const REFETCH = process.argv.includes("--refetch-news");
const KEY = process.env.FINNHUB_API_KEY?.trim();
if (!KEY) { log("FINNHUB_API_KEY absent : collecte marché ignorée (le reste du desk fonctionne sans)."); process.exit(0); }
const startedAt = new Date().toISOString();
const today = startedAt.slice(0, 10);
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
const problems: string[] = [];
const disabled = new Set<string>();
let calls = 0, last = 0;

async function fh<T>(path: string, params: Record<string, string>): Promise<T | null> {
  if (disabled.has(path)) return null;
  const url = `https://finnhub.io/api/v1${path}?${new URLSearchParams(params)}`;
  for (let attempt = 1; attempt <= 4; attempt++) {
    const wait = last + 1050 - Date.now(); // ≤ 57 appels/min, sous la limite de 60
    if (wait > 0) await sleep(wait);
    last = Date.now(); calls++;
    let r: Response;
    try { r = await fetch(url, { headers: { "X-Finnhub-Token": KEY! } }); }
    catch (e) { await sleep(3000 * attempt); if (attempt === 4) { problems.push(`Finnhub ${path} ${params.symbol ?? ""} : réseau (${(e as Error).message})`); return null; } continue; } // coupure réseau : on réessaie au lieu d'interrompre toute la collecte
    if (r.ok) return await r.json() as T;
    if (r.status === 429) { await sleep(30_000 * attempt); continue; }
    if (r.status === 401 || r.status === 403) { disabled.add(path); problems.push(`Finnhub ${path} : accès refusé (${r.status}) — endpoint non inclus dans l'offre ou clé invalide`); return null; }
    if (r.status >= 500) { await sleep(2000 * attempt); continue; }
    problems.push(`Finnhub ${path} ${params.symbol ?? ""} : HTTP ${r.status}`); return null;
  }
  problems.push(`Finnhub ${path} ${params.symbol ?? ""} : abandon après 4 tentatives`); return null;
}

const companies = d1(`SELECT ticker, name FROM companies WHERE conviction_summary_json IS NOT NULL ORDER BY ticker`) as { ticker: string; name: string }[];
const tickers = companies.map((r) => r.ticker);
const nameOf = new Map(companies.map((r) => [r.ticker, r.name]));
const lastNews = new Map((d1(`SELECT ticker, MAX(published_at) last FROM news GROUP BY ticker`) as any[]).map((r) => [r.ticker, String(r.last).slice(0, 10)]));
log(`## Synchro marché (Finnhub) — ${startedAt}\n\n${tickers.length} tickers suivis`);

const out: string[] = [];
let quotes = 0, newsRows = 0, newsDropped = 0, returns = 0;
for (const t of tickers) {
  const sym = finnhubSymbol(t);
  const qt = await fh<{ c: number; pc: number; dp: number; t: number }>("/quote", { symbol: sym });
  const pr = await fh<{ marketCapitalization?: number; shareOutstanding?: number; currency?: string; logo?: string; weburl?: string }>("/stock/profile2", { symbol: sym });
  if (qt && qt.c > 0) {
    quotes++;
    out.push(`INSERT INTO quotes (ticker, price, prev_close, change_pct, quote_time, market_cap_usd, shares_outstanding, currency, profile_retrieved_at, retrieved_at, source_id, logo_url, web_url) VALUES (${[
      t, qt.c, qt.pc, qt.dp, qt.t ? new Date(qt.t * 1000).toISOString() : null,
      pr?.marketCapitalization && pr.currency === "USD" ? pr.marketCapitalization * 1e6 : null,
      pr?.shareOutstanding ? pr.shareOutstanding * 1e6 : null, pr?.currency ?? null, pr ? startedAt : null, startedAt, "finnhub",
      /^https:\/\//.test(pr?.logo ?? "") ? pr!.logo : null, /^https?:\/\//.test(pr?.weburl ?? "") ? pr!.weburl : null].map(q).join(", ")})
ON CONFLICT(ticker) DO UPDATE SET price=excluded.price, prev_close=excluded.prev_close, change_pct=excluded.change_pct, quote_time=excluded.quote_time, retrieved_at=excluded.retrieved_at,
  market_cap_usd=COALESCE(excluded.market_cap_usd, quotes.market_cap_usd), shares_outstanding=COALESCE(excluded.shares_outstanding, quotes.shares_outstanding), currency=COALESCE(excluded.currency, quotes.currency), profile_retrieved_at=COALESCE(excluded.profile_retrieved_at, quotes.profile_retrieved_at), logo_url=COALESCE(excluded.logo_url, quotes.logo_url), web_url=COALESCE(excluded.web_url, quotes.web_url);`);
  } else if (qt) problems.push(`${t} : cours absent chez Finnhub (symbole ${sym})`);
  // Variations sur plusieurs horizons : calculées par Finnhub (données quotidiennes), offre gratuite.
  const mt = qt && qt.c > 0 ? await fh<{ metric?: Record<string, number | null> }>("/stock/metric", { symbol: sym, metric: "price" }) : null;
  const m = mt?.metric ?? {}, rv = (k: string) => (typeof m[k] === "number" && Number.isFinite(m[k]) ? m[k] : null);
  const r5 = rv("5DayPriceReturnDaily"), rm = rv("monthToDatePriceReturnDaily"), ry = rv("yearToDatePriceReturnDaily"), r52 = rv("52WeekPriceReturnDaily");
  if ([r5, rm, ry, r52].some((v) => v !== null)) {
    returns++;
    out.push(`UPDATE quotes SET ret_5d = ${q(r5)}, ret_mtd = ${q(rm)}, ret_ytd = ${q(ry)}, ret_52w = ${q(r52)}, returns_retrieved_at = ${q(startedAt)} WHERE ticker = ${q(t)};`);
  }
  const from = REFETCH ? daysAgo(30) : lastNews.get(t) ?? daysAgo(30);
  const news = await fh<{ id: number; datetime: number; headline: string; summary?: string; source: string; url: string }[]>("/company-news", { symbol: sym, from, to: today });
  const usable = (news ?? []).filter((n) => n.url && n.headline);
  const relevant = usable.filter((n) => newsRelevant(n.headline, n.summary, nameOf.get(t) ?? t, t));
  newsDropped += usable.length - relevant.length;
  if (REFETCH && news) out.push(`DELETE FROM news WHERE ticker = ${q(t)} AND published_at >= ${q(from)};`);
  for (const n of relevant.sort((a, b) => b.datetime - a.datetime).slice(0, 15)) {
    newsRows++;
    const id = `finnhub:${n.id || createHash("sha256").update(n.url).digest("hex").slice(0, 16)}`;
    out.push(`INSERT INTO news (id, ticker, published_at, headline, publisher, url, retrieved_at, source_id, summary) VALUES (${[id, t, new Date(n.datetime * 1000).toISOString(), n.headline.slice(0, 400), n.source, n.url, startedAt, "finnhub", n.summary ? n.summary.slice(0, 800) : null].map(q).join(", ")}) ON CONFLICT(id) DO UPDATE SET summary = COALESCE(news.summary, excluded.summary);`);
  }
}

// Calendrier de résultats : un appel pour tout le marché, filtré sur l'univers.
const cal = await fh<{ earningsCalendar: { date: string; hour?: string; quarter?: number; year?: number; epsEstimate?: number | null; revenueEstimate?: number | null; symbol: string }[] }>("/calendar/earnings", { from: today, to: new Date(Date.now() + 75 * 86_400_000).toISOString().slice(0, 10) });
const bySym = new Map(tickers.map((t) => [finnhubSymbol(t), t]));
let calRows = 0;
for (const e of cal?.earningsCalendar ?? []) {
  const t = bySym.get(e.symbol);
  if (!t) continue;
  calRows++;
  out.push(`INSERT INTO earnings_calendar (ticker, report_date, hour, fiscal_quarter, fiscal_year, eps_estimate, revenue_estimate, retrieved_at, source_id) VALUES (${[t, e.date, e.hour || null, e.quarter ?? null, e.year ?? null, e.epsEstimate ?? null, e.revenueEstimate ?? null, startedAt, "finnhub"].map(q).join(", ")})
ON CONFLICT(ticker, report_date) DO UPDATE SET hour=excluded.hour, eps_estimate=excluded.eps_estimate, revenue_estimate=excluded.revenue_estimate, retrieved_at=excluded.retrieved_at;`);
}
// Une date annoncée qui a disparu du calendrier n'est plus fiable : on la retire si elle est future.
if (cal) out.push(`DELETE FROM earnings_calendar WHERE report_date >= ${q(today)} AND retrieved_at < ${q(startedAt)};`);
out.push(`DELETE FROM earnings_calendar WHERE report_date < ${q(daysAgo(14))};`);
out.push(`DELETE FROM news WHERE published_at < ${q(daysAgo(120))};`);

const status = quotes === 0 ? "error" : problems.length ? "partial" : "success";
out.push(`UPDATE sources SET status = 'connected' WHERE id = 'finnhub';`);
out.push(`INSERT INTO sync_runs (id, source_id, job_name, started_at, finished_at, status, source_period, records_seen, records_inserted, records_updated, error_message) VALUES (${[`sync-market-${startedAt}`, "finnhub", "sync-market", startedAt, new Date().toISOString(), status, today, tickers.length, newsRows, quotes, problems.length ? problems.slice(0, 20).join(" | ").slice(0, 1800) : null].map(q).join(", ")});`);
log(`- appels Finnhub : ${calls} · cours : ${quotes}/${tickers.length} · variations : ${returns} · actualités retenues : ${newsRows} (écartées hors sujet : ${newsDropped}) · dates de résultats : ${calRows} · statut : **${status}**`);
if (problems.length) log(`\n### Points signalés\n${problems.slice(0, 40).map((p) => `- ${p}`).join("\n")}`);
if (DRY) { log("\n(--dry-run : rien n'est écrit en base)"); process.exit(0); }
d1File("sync-market.sql", out);
log("\nÉcriture D1 terminée.");
if (status === "error") process.exit(1);
