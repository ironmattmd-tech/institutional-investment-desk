/**
 * Robot « sociétés » (GitHub Actions, chaque jour après la synchro 13F).
 * 1. dernière période 13F couverte par au moins la moitié de l'univers + période précédente ;
 * 2. émetteurs détenus à ≥ 1 % par au moins un gérant suivi ;
 * 3. CUSIP → ticker (OpenFIGI, mis en cache), ticker → CIK (company_tickers.json de la SEC) ;
 * 4. conviction des gérants par émetteur (CIK : classes d'actions réunies) ;
 * 5. submissions SEC : profil, derniers dépôts ; companyfacts XBRL si un nouveau rapport est déposé ;
 * 6. écriture D1 minimale (lignes inchangées non réécrites, quota gratuit).
 * Usage : SEC_USER_AGENT=… CLOUDFLARE_API_TOKEN=… [OPENFIGI_API_KEY=…] npx tsx scripts/sync-companies.ts [--dry-run]
 */
import { createHash } from "node:crypto";
import { d1, d1File, q, log, sleep, chunks } from "./lib.ts";
import { createSecClient, SecHttpError } from "../src/sec/client.ts";
import { padCik } from "../src/sec/submissions.ts";
import { parseIssuerSubmissions } from "../src/sec/events.ts";
import { extractFundamentals, computeMetrics, isFinancialSic, type CompanyFacts } from "../src/sec/xbrl.ts";
import { interpretFigi, tickerIndex, type FigiResult, type Mapping } from "../src/openfigi.ts";
import { aggregate, resolveActiveFilings, type FilingRec, type HoldingRec, type Position } from "../src/portfolio.ts";
import { computeConviction, summarize } from "../src/conviction.ts";

const DRY = process.argv.includes("--dry-run");
const FORCE = process.argv.includes("--refresh-facts"); // recalcul complet (après une évolution des métriques)
const MIN_WEIGHT = 0.01;
const FACTS_MAX_AGE_DAYS = 30;
const startedAt = new Date().toISOString();
const sec = createSecClient({ userAgent: process.env.SEC_USER_AGENT ?? "" });
const sha = (x: unknown) => createHash("sha256").update(JSON.stringify(x)).digest("hex").slice(0, 32);
const problems: string[] = [];

// 1. Périodes
const universe = d1(`SELECT id, display_name FROM investors WHERE in_universe = 1`) as { id: string; display_name: string }[];
const names = new Map(universe.map((u) => [u.id, u.display_name]));
const filings = d1(`SELECT accession_number, form_type, filing_date, report_period, amendment_type, parse_status, investor_id FROM filings WHERE parse_status = 'parsed'`) as (FilingRec & { investor_id: string })[];
const cover = new Map<string, Set<string>>();
for (const f of filings) if (names.has(f.investor_id)) (cover.get(f.report_period) ?? cover.set(f.report_period, new Set()).get(f.report_period)!).add(f.investor_id);
const periods = [...cover.keys()].sort().reverse();
const period = periods.find((p) => cover.get(p)!.size >= universe.length / 2) ?? periods[0];
const prevPeriod = periods.find((p) => p < period) ?? null;
if (!period) { log("Aucun dépôt 13F en base : rien à faire."); process.exit(0); }
log(`## Synchro sociétés — ${startedAt}\n\nPériode 13F de référence : **${period}** (${cover.get(period)!.size}/${universe.length} gérants), précédente : ${prevPeriod ?? "—"}`);

// 2. Positions agrégées par gérant
const active = new Map<string, { cur: string[]; prev: string[] | null }>();
for (const id of names.keys()) {
  const mine = filings.filter((f) => f.investor_id === id);
  const cur = resolveActiveFilings(mine.filter((f) => f.report_period === period)).active;
  if (!cur.length) continue;
  const prev = prevPeriod ? resolveActiveFilings(mine.filter((f) => f.report_period === prevPeriod)).active : [];
  active.set(id, { cur, prev: prev.length ? prev : null });
}
const allAcc = [...active.values()].flatMap((a) => [...a.cur, ...(a.prev ?? [])]);
const rows: HoldingRec[] = [];
for (const c of chunks(allAcc, 60)) rows.push(...d1(`SELECT filing_id, cusip, issuer_name, class_title, value_reported, value_unit, shares_or_principal, share_type, put_call FROM holdings WHERE filing_id IN (${c.map(q).join(",")})`));
const books = new Map<string, { name: string; cur: Position[]; prev: Position[] | null }>();
for (const [id, a] of active) books.set(id, {
  name: names.get(id)!,
  cur: aggregate(rows.filter((r) => a.cur.includes(r.filing_id))).positions,
  prev: a.prev ? aggregate(rows.filter((r) => a.prev!.includes(r.filing_id))).positions : null,
});

// Émetteurs (CUSIP à 6 caractères) détenus à ≥ 1 % par au moins un gérant, et leurs CUSIP d'actions.
const issuerWeight = new Map<string, number>();
const issuerCusips = new Map<string, Map<string, { value: number; name: string }>>();
for (const b of books.values()) {
  const w = new Map<string, number>();
  for (const p of b.cur) {
    if (p.put_call || p.share_type === "PRN") continue;
    const k = p.cusip.slice(0, 6);
    w.set(k, (w.get(k) ?? 0) + (p.weight ?? 0));
    const m = issuerCusips.get(k) ?? issuerCusips.set(k, new Map()).get(k)!;
    const e = m.get(p.cusip) ?? { value: 0, name: p.issuer_name };
    e.value += p.value_usd ?? 0; m.set(p.cusip, e);
  }
  for (const [k, v] of w) issuerWeight.set(k, Math.max(issuerWeight.get(k) ?? 0, v));
}
const selected6 = [...issuerWeight].filter(([, v]) => v >= MIN_WEIGHT).map(([k]) => k);
const candidateCusips = selected6.flatMap((k) => [...issuerCusips.get(k)!.keys()]);
log(`- émetteurs retenus (≥ ${MIN_WEIGHT * 100} % chez au moins un gérant) : ${selected6.length} · CUSIP d'actions : ${candidateCusips.length}`);

// 3. CUSIP → ticker (cache), ticker → CIK
const cached = new Map((d1(`SELECT cusip, ticker, cik, map_status, mapped_at FROM securities`) as any[]).map((r) => [r.cusip, r]));
const stale = (r: any) => !r || r.map_status === "error" || (r.map_status === "no_match" && Date.now() - Date.parse(r.mapped_at) > 30 * 86_400_000);
const toMap = candidateCusips.filter((c) => stale(cached.get(c)));
const key = process.env.OPENFIGI_API_KEY?.trim();
const perReq = key ? 100 : 10, gap = key ? 300 : 2600;
const mapped = new Map<string, Mapping>();
async function figi(jobs: { idType: string; idValue: string; exchCode?: string }[]): Promise<FigiResult[] | null> {
  for (let attempt = 1; attempt <= 4; attempt++) {
    const r = await fetch("https://api.openfigi.com/v3/mapping", {
      method: "POST", headers: { "Content-Type": "application/json", ...(key ? { "X-OPENFIGI-APIKEY": key } : {}) }, body: JSON.stringify(jobs),
    });
    await sleep(gap);
    if (r.status === 429) { await sleep(60_000); continue; }
    if (!r.ok) { problems.push(`OpenFIGI ${r.status}`); return null; }
    return await r.json() as FigiResult[];
  }
  return null;
}
// 1er passage : CUSIP, cotation composite US.
for (const c of chunks(toMap, perReq)) {
  const res = await figi(c.map((cusip) => ({ idType: "ID_CUSIP", idValue: cusip, exchCode: "US" })));
  c.forEach((cusip, i) => mapped.set(cusip, interpretFigi(cusip, res?.[i])));
}
// 2e passage pour les échecs : identifiant CINS (CUSIP d'émetteur non américain, commence par une lettre) ou CUSIP sans filtre de place,
// en n'acceptant qu'une cotation US.
const retry = toMap.filter((c) => mapped.get(c)?.map_status !== "mapped");
for (const c of chunks(retry, perReq)) {
  const res = await figi(c.map((cusip) => ({ idType: /^[A-Z]/.test(cusip) ? "ID_CINS" : "ID_CUSIP", idValue: cusip })));
  c.forEach((cusip, i) => { const m = interpretFigi(cusip, res?.[i], true); if (m.map_status === "mapped") mapped.set(cusip, { ...m, map_note: ["2e passage", m.map_note].filter(Boolean).join(" ; ") }); });
}
const secTickers = tickerIndex(await sec.getJson<any>("https://www.sec.gov/files/company_tickers.json"));
const secStatements: string[] = [];
const cusipCik = new Map<string, string>();
const cusipTicker = new Map<string, string>();
for (const cusip of candidateCusips) {
  const m = mapped.get(cusip);
  const c = cached.get(cusip);
  const ticker = m ? m.ticker : c?.ticker ?? null;
  const cik = ticker ? secTickers.get(ticker)?.cik ?? null : null;
  if (ticker) cusipTicker.set(cusip, ticker);
  if (cik) cusipCik.set(cusip, cik);
  const name = issuerCusips.get(cusip.slice(0, 6))!.get(cusip)!.name;
  if (m || (c && c.cik !== cik)) {
    const note = m?.map_note ?? null;
    secStatements.push(`INSERT INTO securities (cusip, issuer_cusip6, issuer_name, ticker, figi, composite_figi, security_type, exch_code, cik, map_status, map_note, mapped_at) VALUES (${[cusip, cusip.slice(0, 6), name, ticker, m?.figi, m?.composite_figi, m?.security_type, m?.exch_code, cik, m?.map_status ?? c.map_status, ticker && !cik ? [note, "ticker absent de company_tickers.json (SEC)"].filter(Boolean).join(" ; ") : note, m ? startedAt : c.mapped_at].map(q).join(", ")})
ON CONFLICT(cusip) DO UPDATE SET ticker=excluded.ticker, cik=excluded.cik, ${m ? "figi=excluded.figi, composite_figi=excluded.composite_figi, security_type=excluded.security_type, exch_code=excluded.exch_code, map_status=excluded.map_status, mapped_at=excluded.mapped_at," : ""} map_note=excluded.map_note;`);
  }
}
const cik6 = new Map<string, string>();
for (const [cusip, cik] of cusipCik) if (!cik6.has(cusip.slice(0, 6))) cik6.set(cusip.slice(0, 6), cik);
const keyOf = (cusip: string) => cusipCik.get(cusip) ?? cik6.get(cusip.slice(0, 6)) ?? null;
log(`- OpenFIGI : ${toMap.length} CUSIP interrogés · ${candidateCusips.filter((c) => keyOf(c)).length}/${candidateCusips.length} rattachés à un CIK`);
const unresolved = selected6.filter((k) => ![...issuerCusips.get(k)!.keys()].some((c) => keyOf(c)));
if (unresolved.length) {
  const why = (k: string) => { const c = [...issuerCusips.get(k)!.keys()][0]; const t = mapped.get(c)?.ticker ?? cached.get(c)?.ticker; return `${[...issuerCusips.get(k)!.values()][0].name} (${c}${t ? ` → ${t}, absent de company_tickers` : " → pas de cotation US trouvée"})`; };
  problems.push(`${unresolved.length} émetteur(s) sans CIK SEC — non suivis : ${unresolved.map(why).join(", ")}`);
}

// 4. Conviction par CIK
const conv = computeConviction(books, keyOf, period, prevPeriod, MIN_WEIGHT);
const companiesCiks = [...conv].filter(([, c]) => c.holders.length > 0).map(([cik]) => cik);
// Ticker principal : la classe la plus détenue en valeur.
const mainTicker = new Map<string, { ticker: string; value: number; cusip6: string; name: string }>();
for (const k of selected6) for (const [cusip, e] of issuerCusips.get(k)!) {
  const cik = keyOf(cusip), t = cusipTicker.get(cusip);
  if (!cik || !t) continue;
  const cur = mainTicker.get(cik);
  if (!cur || e.value > cur.value) mainTicker.set(cik, { ticker: t, value: e.value, cusip6: k, name: e.name });
}

// 5. Submissions + companyfacts
const existing = new Map((d1(`SELECT cik, ticker, last_filing_accession, facts_retrieved_at, content_hash FROM companies`) as any[]).map((r) => [r.cik, r]));
const since = new Date(Date.now() - 548 * 86_400_000).toISOString().slice(0, 10);
const out: string[] = [...secStatements];
let factsFetched = 0, written = 0, eventsSeen = 0, errors = 0;
for (const cik of companiesCiks) {
  const mt = mainTicker.get(cik);
  if (!mt) { problems.push(`CIK ${cik} : aucun ticker principal`); continue; }
  const c = conv.get(cik)!, summary = summarize(c);
  let sub;
  try { sub = parseIssuerSubmissions(await sec.getJson(`https://data.sec.gov/submissions/CIK${padCik(cik)}.json`), cik, since); }
  catch (e) { errors++; problems.push(`${mt.ticker} : submissions — ${(e as Error).message}`); continue; }
  eventsSeen += sub.events.length;
  for (const ev of sub.events) out.push(`INSERT OR IGNORE INTO sec_events (accession_number, cik, form, filing_date, report_date, items, description, url) VALUES (${[ev.accession_number, ev.cik, ev.form, ev.filing_date, ev.report_date, ev.items, ev.description, ev.url].map(q).join(", ")});`);
  const old = existing.get(cik);
  const fin = isFinancialSic(sub.profile.sic);
  const hash = sha([mt.ticker, sub.profile, c]);
  const needFacts = FORCE || !old?.facts_retrieved_at || old.last_filing_accession !== sub.lastReport || Date.now() - Date.parse(old.facts_retrieved_at) > FACTS_MAX_AGE_DAYS * 86_400_000;
  let factsCols: Record<string, unknown> = {};
  let status = "ok", note: string | null = null;
  if (needFacts) {
    try {
      const cf = await sec.getJson<CompanyFacts>(`https://data.sec.gov/api/xbrl/companyfacts/CIK${padCik(cik)}.json`);
      factsFetched++;
      const f = extractFundamentals(cf);
      if (!f) { status = "partial"; note = "Aucun fait XBRL exploitable (us-gaap / ifrs-full)."; }
      else {
        const m = computeMetrics(f, fin);
        if (f.annual.length < 3) { status = "partial"; note = `Historique XBRL court (${f.annual.length} exercice(s)).`; }
        factsCols = { fundamentals_json: JSON.stringify(f), metrics_json: JSON.stringify(m), taxonomy: f.taxonomy, reporting_currency: f.currency };
      }
    } catch (e) {
      if (e instanceof SecHttpError && e.status === 404) { status = "partial"; note = "Pas de données XBRL publiées par la SEC pour cet émetteur."; }
      else { errors++; status = "error"; note = `companyfacts : ${(e as Error).message}`; }
    }
    // Une erreur réseau n'est pas mémorisée comme collecte réussie : nouvel essai au prochain passage.
    if (status !== "error") factsCols = { ...factsCols, facts_retrieved_at: startedAt, last_filing_accession: sub.lastReport };
  }
  if (!needFacts && old?.content_hash === hash) continue; // rien n'a changé : aucune écriture
  const cols: Record<string, unknown> = {
    cik, ticker: mt.ticker, name: sub.profile.name || mt.name, issuer_cusip6: mt.cusip6, sic: sub.profile.sic, sic_description: sub.profile.sic_description,
    is_financial: fin ? 1 : 0, fiscal_year_end: sub.profile.fiscal_year_end, conviction_json: JSON.stringify(c), conviction_summary_json: JSON.stringify(summary),
    content_hash: hash, submissions_retrieved_at: startedAt, updated_at: startedAt, ...factsCols,
    ...(needFacts ? { status, status_note: note } : {}),
  };
  const keys = Object.keys(cols);
  out.push(`INSERT INTO companies (${keys.join(", ")}) VALUES (${keys.map((k) => q(cols[k])).join(", ")})
ON CONFLICT(cik) DO UPDATE SET ${keys.filter((k) => k !== "cik").map((k) => `${k}=excluded.${k}`).join(", ")};`);
  written++;
}
if (companiesCiks.length) out.push(`UPDATE companies SET conviction_json = NULL, conviction_summary_json = NULL, content_hash = NULL WHERE conviction_summary_json IS NOT NULL AND cik NOT IN (${companiesCiks.map(q).join(",")});`);
out.push(`DELETE FROM sec_events WHERE filing_date < ${q(since)};`);

const status = errors === 0 ? "success" : written > 0 ? "partial" : "error";
const msg = problems.length ? problems.slice(0, 20).join(" | ").slice(0, 1800) : null;
out.push(`UPDATE sources SET status = 'connected' WHERE id IN ('sec_company_facts', 'openfigi');`);
out.push(`INSERT INTO sync_runs (id, source_id, job_name, started_at, finished_at, status, source_period, records_seen, records_inserted, records_updated, error_message) VALUES (${[`sync-companies-${startedAt}`, "sec_company_facts", "sync-companies", startedAt, new Date().toISOString(), status, period, companiesCiks.length, factsFetched, written, msg].map(q).join(", ")});`);
out.push(`INSERT INTO sync_runs (id, source_id, job_name, started_at, finished_at, status, source_period, records_seen, records_inserted, records_updated, error_message) VALUES (${[`sync-openfigi-${startedAt}`, "openfigi", "sync-companies", startedAt, new Date().toISOString(), problems.some((p) => p.startsWith("OpenFIGI")) ? "partial" : "success", null, toMap.length, [...mapped.values()].filter((m) => m.map_status === "mapped").length, secStatements.length, null].map(q).join(", ")});`);

log(`- sociétés suivies : ${companiesCiks.length} · fiches réécrites : ${written} · companyfacts téléchargés : ${factsFetched} · dépôts récents vus : ${eventsSeen} · erreurs : ${errors} · statut : **${status}**`);
if (problems.length) log(`\n### Points signalés\n${problems.map((p) => `- ${p}`).join("\n")}`);
if (DRY) { log("\n(--dry-run : rien n'est écrit en base)"); process.exit(0); }
d1File("sync-companies.sql", out);
log("\nÉcriture D1 terminée.");
if (status === "error") process.exit(1);
