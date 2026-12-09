/**
 * Repérage (lecture seule) des sources de lettres / thèses déposées à la SEC pour les gérants suivis :
 * rapports N-CSR des fonds communs qu'ils gèrent, et Schedule 13D (déclarations d'intention, activistes).
 * Usage : SEC_USER_AGENT=… CLOUDFLARE_API_TOKEN=… npx tsx scripts/discover-letters.ts
 */
import { createSecClient } from "../src/sec/client.ts";
import { padCik } from "../src/sec/submissions.ts";
import { d1, log } from "./lib.ts";

const sec = createSecClient({ userAgent: process.env.SEC_USER_AGENT ?? "" });
// Tickers de fonds candidats (à vérifier) par gérant.
const FUND_TICKERS: Record<string, string[]> = {
  "harris-associates": ["OAKMX", "OAKLX", "OAKIX"], southeastern: ["LLPFX", "LLSCX", "LLINX"], "ruane-cunniff": ["SEQUX"],
  "third-avenue": ["TAVFX", "TASCX", "TAREX"], "fairholme-capital": ["FAIRX"], "akre-capital": ["AKREX", "AKRIX"],
  "giverny-capital": [], "semper-augustus": [], "markel-group": [], "greenlight-capital": [], "oaktree": [],
};
const mf = await sec.getJson<{ fields: string[]; data: (string | number)[][] }>("https://www.sec.gov/files/company_tickers_mf.json");
const iC = mf.fields.indexOf("cik"), iT = mf.fields.indexOf("symbol"), iS = mf.fields.indexOf("seriesId");
const byTicker = new Map(mf.data.map((r) => [String(r[iT]), { cik: String(r[iC]), series: String(r[iS]) }]));
log("## Fonds (N-CSR)");
const seen = new Set<string>();
for (const [inv, tks] of Object.entries(FUND_TICKERS)) for (const t of tks) {
  const hit = byTicker.get(t);
  if (!hit) { log(`- ${inv} ${t} : introuvable`); continue; }
  const key = hit.cik; if (seen.has(key)) { log(`- ${inv} ${t} : CIK ${hit.cik} (déjà vu)`); continue; } seen.add(key);
  const s = await sec.getJson<any>(`https://data.sec.gov/submissions/CIK${padCik(hit.cik)}.json`);
  const r = s.filings.recent; const rows: string[] = [];
  for (let i = 0; i < r.form.length && rows.length < 4; i++) if (/^N-CSRS?$/.test(r.form[i])) rows.push(`${r.form[i]} ${r.filingDate[i]} ${r.accessionNumber[i]} ${r.primaryDocument[i]}`);
  log(`- ${inv} ${t} : CIK ${hit.cik} « ${s.name} » · ${rows.join(" | ") || "aucun N-CSR récent"}`);
}
log("\n## Schedule 13D déposés par les déclarants suivis (24 mois)");
const filers = d1(`SELECT f.cik, f.investor_id FROM investor_filers f JOIN investors i ON i.id = f.investor_id WHERE i.in_universe = 1`);
const since = new Date(Date.now() - 730 * 864e5).toISOString().slice(0, 10);
for (const f of filers) {
  const s = await sec.getJson<any>(`https://data.sec.gov/submissions/CIK${padCik(f.cik)}.json`).catch(() => null);
  if (!s) { log(`- ${f.investor_id} : submissions indisponible`); continue; }
  const r = s.filings.recent; const forms: Record<string, number> = {}; let ex = "";
  for (let i = 0; i < r.form.length; i++) if (r.filingDate[i] >= since && /13D|DFAN14A|PREC14A|^PX14A6G/.test(r.form[i])) { forms[r.form[i]] = (forms[r.form[i]] || 0) + 1; ex ||= `${r.form[i]} ${r.filingDate[i]} ${r.accessionNumber[i]} ${r.primaryDocument[i]}`; }
  log(`- ${f.investor_id} (${f.cik}) : ${JSON.stringify(forms)}${ex ? " · ex. " + ex : ""}`);
}
