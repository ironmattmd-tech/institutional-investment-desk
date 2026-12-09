/**
 * Collecte des documents publiés par les gérants suivis (SEC EDGAR) :
 * - Schedule 13D / 13D/A déposés par leurs CIK (24 derniers mois) : société visée et Item 4 (intention) ;
 * - rapports N-CSR / N-CSRS des fonds communs qu'ils gèrent : discussion du gérant.
 * Les thèses sont extraites ensuite par le Worker (src/theses.ts). N'ajoute que les documents nouveaux.
 * Usage : SEC_USER_AGENT=… CLOUDFLARE_API_TOKEN=… npx tsx scripts/sync-letters.ts [--dry-run] [--max=300]
 */
import { createSecClient } from "../src/sec/client.ts";
import { padCik } from "../src/sec/submissions.ts";
import { ncsrDiscussion, parse13DHtml, parse13DXml } from "../src/sec/letters.ts";
import { d1, d1File, log, q } from "./lib.ts";

const DRY = process.argv.includes("--dry-run");
const MAX = Number(process.argv.find((a: string) => a.startsWith("--max="))?.slice(6) ?? 300);
const sec = createSecClient({ userAgent: process.env.SEC_USER_AGENT ?? "" });
const now = new Date().toISOString();
const since13D = new Date(Date.now() - 730 * 864e5).toISOString().slice(0, 10);
const sinceNcsr = new Date(Date.now() - 550 * 864e5).toISOString().slice(0, 10);
// Fonds communs gérés par les gérants suivis (CIK du registrant, vérifiés via company_tickers_mf.json : OAKMX, SEQUX, TAVFX, FAIRX).
const FUNDS: Record<string, string> = { "872323": "harris-associates", "89043": "ruane-cunniff", "1031661": "third-avenue", "1096344": "fairholme-capital" };

const known = new Set(d1(`SELECT id FROM manager_docs`).map((r: any) => r.id));
const filers = d1(`SELECT f.cik, f.investor_id FROM investor_filers f JOIN investors i ON i.id = f.investor_id WHERE i.in_universe = 1`);
const out: string[] = []; let added = 0, skipped = 0, errors = 0;
const docUrl = (cik: string, acc: string, doc: string) => `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${acc.replace(/-/g, "")}/${doc}`;
const insert = (r: Record<string, unknown>) => out.push(`INSERT OR IGNORE INTO manager_docs (id, investor_id, kind, form_type, title, url, filed_at, event_date, issuer_name, issuer_cusip, body, retrieved_at, extracted_at, extract_error) VALUES (${[r.id, r.investor_id, r.kind, r.form_type, r.title, r.url, r.filed_at, r.event_date ?? null, r.issuer_name ?? null, r.issuer_cusip ?? null, r.body ?? null, now, r.extracted_at ?? null, r.extract_error ?? null].map(q).join(", ")});`);

type Sub = { name: string; filings: { recent: Record<string, string[]> } };
async function recent(cik: string) { const s = await sec.getJson<Sub>(`https://data.sec.gov/submissions/CIK${padCik(cik)}.json`); return { name: s.name, r: s.filings.recent }; }

// 1) Schedule 13D
for (const f of filers) {
  if (added >= MAX) break;
  let sub; try { sub = await recent(f.cik); } catch (e) { errors++; log(`- ${f.investor_id} : submissions indisponible (${(e as Error).message})`); continue; }
  const { r } = sub;
  for (let i = 0; i < r.form.length && added < MAX; i++) {
    if (!/^(SC 13D|SCHEDULE 13D)(\/A)?$/.test(r.form[i]) || r.filingDate[i] < since13D) continue;
    const acc = r.accessionNumber[i]; if (known.has(acc)) { skipped++; continue; } known.add(acc);
    const prim = r.primaryDocument[i] ?? "";
    try {
      const isXml = /primary_doc\.xml$/.test(prim);
      const raw = await sec.getText(docUrl(f.cik, acc, isXml ? "primary_doc.xml" : prim));
      const d = isXml ? parse13DXml(raw) : parse13DHtml(raw);
      const issuerCik = raw.match(/<issuerCIK>(\d+)<\/issuerCIK>/)?.[1];
      if (issuerCik && Number(issuerCik) === Number(f.cik)) continue; // déposé par un tiers sur ce gérant
      insert({ id: acc, investor_id: f.investor_id, kind: "13d", form_type: r.form[i], title: `${r.form[i]} — ${d.issuer_name ?? "société visée"}`, url: docUrl(f.cik, acc, prim), filed_at: r.filingDate[i],
        event_date: d.event_date, issuer_name: d.issuer_name, issuer_cusip: d.issuer_cusip, body: d.purpose?.slice(0, 12000) ?? null,
        ...(d.purpose ? {} : { extracted_at: now, extract_error: "Item 4 introuvable" }) });
      added++;
    } catch (e) { errors++; log(`- ${f.investor_id} ${acc} : ${(e as Error).message}`); }
  }
}
// 2) N-CSR des fonds
for (const [cik, inv] of Object.entries(FUNDS)) {
  let sub; try { sub = await recent(cik); } catch (e) { errors++; log(`- ${inv} fonds ${cik} : ${(e as Error).message}`); continue; }
  const { r, name } = sub;
  for (let i = 0; i < r.form.length; i++) {
    if (!/^N-CSRS?$/.test(r.form[i]) || r.filingDate[i] < sinceNcsr) continue;
    const acc = r.accessionNumber[i]; if (known.has(acc)) { skipped++; continue; } known.add(acc);
    try {
      const body = ncsrDiscussion(await sec.getText(docUrl(cik, acc, r.primaryDocument[i])));
      insert({ id: acc, investor_id: inv, kind: "ncsr", form_type: r.form[i], title: `${r.form[i] === "N-CSR" ? "Rapport annuel" : "Rapport semestriel"} — ${name}`, url: docUrl(cik, acc, r.primaryDocument[i]), filed_at: r.filingDate[i],
        event_date: r.reportDate?.[i] || null, body, ...(body ? {} : { extracted_at: now, extract_error: "commentaire du gérant introuvable" }) });
      added++;
    } catch (e) { errors++; log(`- ${inv} ${acc} : ${(e as Error).message}`); }
  }
}
if (added) out.push(`UPDATE sources SET status = 'connected' WHERE id = 'sec_manager_docs';`);
out.push(`INSERT INTO sync_runs (id, source_id, job_name, started_at, finished_at, status, records_seen, records_updated, error_message) VALUES (${[`sync-letters-${now}`, "sec_manager_docs", "sync-letters", now, new Date().toISOString(), errors ? (added ? "partial" : "error") : "success", added + skipped, added, errors ? `${errors} erreur(s)` : null].map(q).join(", ")});`);
log(`## Documents des gérants\n\n- nouveaux : ${added} · déjà connus : ${skipped} · erreurs : ${errors}`);
if (!DRY) d1File("/tmp/letters.sql", out);
