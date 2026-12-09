/**
 * Actions suivies : screener, fiche, comparatif, fil d'information.
 * Les blocs JSON pré-calculés (métriques, fondamentaux, conviction) sont recopiés tels quels dans la réponse
 * pour rester sous la limite CPU du Worker gratuit. Les données Finnhub ne sont servies que si l'accès est protégé.
 */
import type { Env } from "../env";
import { error } from "../http";
import { isProtected } from "../auth";

const HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" };
const raw = (body: string, status = 200) => new Response(body, { status, headers: HEADERS });
const js = (v: unknown) => JSON.stringify(v ?? null);
/** Fragment JSON déjà sérialisé par le robot (écrit par nous, relu tel quel) ; null si absent. */
const frag = (s: string | null | undefined) => (s && (s[0] === "{" || s[0] === "[") ? s : "null");
const TICKER = /^[A-Z0-9][A-Z0-9.-]{0,11}$/;
const marketNotice = (env: Env) => isProtected(env) ? null : "Cours, actualités et calendrier désactivés : la licence Finnhub (usage personnel) impose un accès protégé. Configure le secret DESK_PASSWORD.";

const SOURCES = {
  fundamentals: "SEC EDGAR companyfacts (XBRL) — reported ; métriques calculated",
  conviction: "SEC Form 13F des gérants suivis — calculated",
  events: "SEC EDGAR submissions — reported",
  market: "Finnhub (offre gratuite, usage personnel) — cours différés, actualités, calendrier de résultats",
};

/** GET /api/v1/stocks — liste du screener. */
export async function stocks(env: Env): Promise<Response> {
  const market = isProtected(env);
  const { results } = await env.DB.prepare(
    `SELECT c.cik, c.ticker, c.name, c.issuer_cusip6, c.sic_description, c.is_financial, c.reporting_currency, c.status, c.status_note, c.metrics_json, c.conviction_summary_json,
            q.price, q.change_pct, q.market_cap_usd, q.quote_time, q.currency AS quote_currency, q.logo_url, q.ret_5d, q.ret_mtd, q.ret_ytd, q.ret_52w,
            (SELECT MIN(report_date) FROM earnings_calendar e WHERE e.ticker = c.ticker AND e.report_date >= date('now')) AS next_earnings
     FROM companies c LEFT JOIN quotes q ON q.ticker = c.ticker WHERE c.conviction_summary_json IS NOT NULL ORDER BY c.ticker`,
  ).all<Record<string, string | number | null>>();
  const rows = results.map((r) => `{"cik":${js(r.cik)},"ticker":${js(r.ticker)},"name":${js(r.name)},"cusip6":${js(r.issuer_cusip6)},"sector":${js(r.sic_description)},"is_financial":${r.is_financial ? "true" : "false"},"currency":${js(r.reporting_currency)},"status":${js(r.status)},"status_note":${js(r.status_note)},"metrics":${frag(r.metrics_json as string)},"conviction":${frag(r.conviction_summary_json as string)},"quote":${market && r.price !== null ? js({ price: r.price, change_pct: r.change_pct, ret_5d: r.ret_5d, ret_mtd: r.ret_mtd, ret_ytd: r.ret_ytd, ret_52w: r.ret_52w, market_cap_usd: r.market_cap_usd, quote_time: r.quote_time, currency: r.quote_currency }) : "null"},"next_earnings":${market ? js(r.next_earnings) : "null"},"logo":${market ? js(r.logo_url ?? null) : "null"}}`);
  return raw(`{"count":${rows.length},"market_data":${market},"market_notice":${js(marketNotice(env))},"sources":${js(SOURCES)},"notice":${js("Outil de tri sur données publiées (SEC) et détentions déclarées (13F). Ce n'est ni une recommandation ni un signal d'achat : les 13F ont jusqu'à 45 jours de retard et les fondamentaux décrivent le passé.")},"rows":[${rows.join(",")}]}`);
}

async function detailRows(env: Env, tickers: string[]) {
  const ph = tickers.map(() => "?").join(",");
  const { results } = await env.DB.prepare(
    `SELECT c.*, q.ret_5d, q.ret_mtd, q.ret_ytd, q.ret_52w, q.price, q.prev_close, q.change_pct, q.market_cap_usd, q.shares_outstanding, q.quote_time, q.currency AS quote_currency, q.retrieved_at AS quote_retrieved_at, q.logo_url, q.web_url
     FROM companies c LEFT JOIN quotes q ON q.ticker = c.ticker WHERE c.ticker IN (${ph})`,
  ).bind(...tickers).all<Record<string, string | number | null>>();
  return results;
}

const companyJson = (r: Record<string, string | number | null>, market: boolean, extra = "") =>
  `{"cik":${js(r.cik)},"ticker":${js(r.ticker)},"name":${js(r.name)},"sector":${js(r.sic_description)},"sic":${js(r.sic)},"is_financial":${r.is_financial ? "true" : "false"},"fiscal_year_end":${js(r.fiscal_year_end)},"currency":${js(r.reporting_currency)},"taxonomy":${js(r.taxonomy)},"status":${js(r.status)},"status_note":${js(r.status_note)},"facts_retrieved_at":${js(r.facts_retrieved_at)},"updated_at":${js(r.updated_at)},"sec_url":${js(`https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${r.cik}&type=&dateb=&owner=include&count=40`)},"metrics":${frag(r.metrics_json as string)},"fundamentals":${frag(r.fundamentals_json as string)},"conviction_summary":${frag(r.conviction_summary_json as string)},"quote":${market && r.price !== null ? js({ price: r.price, prev_close: r.prev_close, change_pct: r.change_pct, ret_5d: r.ret_5d, ret_mtd: r.ret_mtd, ret_ytd: r.ret_ytd, ret_52w: r.ret_52w, market_cap_usd: r.market_cap_usd, shares_outstanding: r.shares_outstanding, quote_time: r.quote_time, currency: r.quote_currency, retrieved_at: r.quote_retrieved_at }) : "null"},"logo":${market ? js(r.logo_url ?? null) : "null"},"web_url":${market ? js(r.web_url ?? null) : "null"}${extra}}`;

/** GET /api/v1/stocks/:ticker — fiche complète. */
export async function stock(env: Env, tickerRaw: string): Promise<Response> {
  const ticker = decodeURIComponent(tickerRaw).toUpperCase().replace(/[./]/g, "-");
  if (!TICKER.test(ticker)) return error(400, "bad_ticker", "Ticker invalide.");
  const market = isProtected(env);
  const [r] = await detailRows(env, [ticker]);
  if (!r) return error(404, "not_found", `${ticker} n'est pas dans l'univers suivi (actions détenues à ≥ 1 % par au moins un gérant).`);
  const stmts = [
    env.DB.prepare("SELECT cusip, ticker, issuer_name, security_type, figi, map_status, map_note FROM securities WHERE cik = ? ORDER BY ticker").bind(r.cik),
    env.DB.prepare("SELECT accession_number, form, filing_date, report_date, items, description, url FROM sec_events WHERE cik = ? ORDER BY filing_date DESC, accession_number DESC LIMIT 30").bind(r.cik),
  ];
  if (market) stmts.push(
    env.DB.prepare("SELECT published_at, headline, publisher, url, direction, impact, topic, rationale FROM news WHERE ticker = ? ORDER BY published_at DESC LIMIT 40").bind(ticker),
    env.DB.prepare("SELECT report_date, hour, fiscal_quarter, fiscal_year, eps_estimate, revenue_estimate, retrieved_at FROM earnings_calendar WHERE ticker = ? AND report_date >= date('now') ORDER BY report_date LIMIT 2").bind(ticker),
  );
  const [classes, events, news, earnings] = await env.DB.batch(stmts);
  const extra = `,"conviction":${frag(r.conviction_json as string)},"classes":${js(classes.results)},"sec_events":${js(events.results)},"news":${market ? js(news.results) : "null"},"next_earnings":${market ? js(earnings.results) : "null"},"market_data":${market},"market_notice":${js(marketNotice(env))},"sources":${js(SOURCES)}`;
  return raw(companyJson(r, market, extra));
}

/** GET /api/v1/compare?tickers=AAA,BBB (2 à 4). */
export async function compare(env: Env, req: Request): Promise<Response> {
  const tickers = [...new Set((new URL(req.url).searchParams.get("tickers") ?? "").split(",").map((t) => t.trim().toUpperCase()).filter(Boolean))];
  if (tickers.length < 1 || tickers.length > 4 || !tickers.every((t) => TICKER.test(t))) return error(400, "bad_tickers", "Paramètre tickers : 1 à 4 tickers séparés par des virgules.");
  const market = isProtected(env);
  const rows = await detailRows(env, tickers);
  const found = new Set(rows.map((r) => r.ticker));
  const ordered = tickers.filter((t) => found.has(t)).map((t) => rows.find((r) => r.ticker === t)!);
  return raw(`{"tickers":${js(tickers)},"missing":${js(tickers.filter((t) => !found.has(t)))},"market_data":${market},"market_notice":${js(marketNotice(env))},"rows":[${ordered.map((r) => companyJson(r, market)).join(",")}]}`);
}

/** GET /api/v1/feed?days=14 — résultats et événements SEC, actualités, prochains résultats. */
export async function feed(env: Env, req: Request): Promise<Response> {
  const days = Math.max(1, Math.min(60, Number(new URL(req.url).searchParams.get("days") ?? 14) || 14));
  const market = isProtected(env);
  const since = `-${days} days`;
  const stmts = [
    env.DB.prepare(`SELECT e.filing_date, e.form, e.items, e.description, e.url, c.ticker, c.name FROM sec_events e JOIN companies c ON c.cik = e.cik
      WHERE e.filing_date >= date('now', ?) AND c.conviction_summary_json IS NOT NULL AND (e.form IN ('10-K','10-Q','20-F','40-F','10-K/A') OR (e.form LIKE '8-K%' AND (e.items LIKE '%2.02%' OR e.items LIKE '%1.01%' OR e.items LIKE '%2.01%' OR e.items LIKE '%5.02%')))
      ORDER BY e.filing_date DESC LIMIT 250`).bind(since),
  ];
  if (market) stmts.push(
    env.DB.prepare(`SELECT n.published_at, n.headline, n.publisher, n.url, n.ticker, c.name, n.direction, n.impact, n.topic, n.rationale FROM news n JOIN companies c ON c.ticker = n.ticker WHERE n.published_at >= datetime('now', ?) ORDER BY n.published_at DESC LIMIT 400`).bind(since),
    env.DB.prepare(`SELECT e.report_date, e.hour, e.eps_estimate, e.revenue_estimate, e.ticker, c.name FROM earnings_calendar e JOIN companies c ON c.ticker = e.ticker WHERE e.report_date >= date('now') ORDER BY e.report_date, e.ticker LIMIT 200`),
  );
  const [events, news, earnings] = await env.DB.batch(stmts);
  return raw(`{"days":${days},"market_data":${market},"market_notice":${js(marketNotice(env))},"sec_events":${js(events.results)},"news":${market ? js(news.results) : "null"},"upcoming_earnings":${market ? js(earnings.results) : "null"},"sources":${js(SOURCES)}}`);
}

/**
 * GET /api/v1/signals?days=30 — actualités classées (INTERPRÉTATION automatique) croisées avec la conviction 13F (FAIT déclaré, calculated).
 * Une ligne par action ayant au moins une actualité classée sur la période.
 */
export async function signals(env: Env, req: Request): Promise<Response> {
  if (!isProtected(env)) return raw(`{"market_data":false,"market_notice":${js(marketNotice(env))},"rows":[],"news":[]}`);
  const days = Math.max(1, Math.min(90, Number(new URL(req.url).searchParams.get("days") ?? 30) || 30));
  const since = `-${days} days`;
  const [agg, top, cov] = await env.DB.batch([
    env.DB.prepare(`SELECT n.ticker, c.name, c.conviction_summary_json, c.conviction_json, q.logo_url, q.change_pct,
        SUM(n.direction = 'bullish' AND n.impact = 'importante') AS bull_imp, SUM(n.direction = 'bullish' AND n.impact = 'significative') AS bull_sig,
        SUM(n.direction = 'bearish' AND n.impact = 'importante') AS bear_imp, SUM(n.direction = 'bearish' AND n.impact = 'significative') AS bear_sig,
        SUM(n.impact = 'négligeable' OR n.direction = 'neutre') AS minor, SUM(n.classified_at IS NOT NULL) AS classified, COUNT(*) AS total, MAX(n.published_at) AS last_at
      FROM news n JOIN companies c ON c.ticker = n.ticker LEFT JOIN quotes q ON q.ticker = n.ticker
      WHERE n.published_at >= datetime('now', ?) GROUP BY n.ticker HAVING classified > 0`).bind(since),
    env.DB.prepare(`SELECT n.ticker, n.published_at, n.headline, n.url, n.publisher, n.direction, n.impact, n.topic, n.rationale FROM news n
      WHERE n.published_at >= datetime('now', ?) AND n.impact IN ('importante', 'significative') AND n.direction IN ('bullish', 'bearish')
      ORDER BY (n.impact = 'importante') DESC, n.published_at DESC LIMIT 600`).bind(since),
    env.DB.prepare(`SELECT COUNT(*) AS total, SUM(classified_at IS NOT NULL) AS classified, MAX(classified_at) AS last_classified FROM news WHERE published_at >= datetime('now', ?)`).bind(since),
  ]);
  const rows = (agg.results as Record<string, string | number | null>[]).map((r) => {
    let holders = "null";
    try { const cj = JSON.parse(String(r.conviction_json ?? "null")); holders = js((cj?.holders ?? []).map((h: any) => ({ name: h.name, weight: h.weight, rank: h.rank, change: h.change }))); } catch { /* bloc absent */ }
    const { conviction_json: _cj, conviction_summary_json: cs, ...rest } = r;
    return `${js(rest).slice(0, -1)},"conviction":${frag(cs as string)},"holders":${holders}}`;
  });
  return raw(`{"days":${days},"market_data":true,"coverage":${js(cov.results[0])},"method":${js("Sens et poids : classification automatique par un modèle de langage (Llama 3.3 70B, Cloudflare Workers AI) à partir du titre et du résumé Finnhub. Critères écrits dans src/sentiment.ts. C'est une interprétation, elle peut se tromper : lis l'article avant d'en tirer quoi que ce soit.")},"rows":[${rows.join(",")}],"news":${js(top.results)}}`);
}
