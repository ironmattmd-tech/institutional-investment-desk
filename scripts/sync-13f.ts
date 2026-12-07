/**
 * Robot de synchronisation 13F (exécuté par GitHub Actions, chaque jour).
 * 1. lit dans D1 les déclarants vérifiés de l'univers et les dépôts déjà connus ;
 * 2. interroge data.sec.gov (submissions) pour chaque déclarant ;
 * 3. pour chaque nouveau 13F-HR / 13F-HR/A récent : index du dépôt, page de garde, information table ;
 * 4. écrit tout dans D1 en une fois (idempotent : upsert par accession, unicité par ligne source).
 * Usage : SEC_USER_AGENT=... CLOUDFLARE_API_TOKEN=... npx tsx scripts/sync-13f.ts [--dry-run] [--quarters=9]
 */
import { execFileSync } from "node:child_process";
import { writeFileSync, appendFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { createSecClient } from "../src/sec/client.ts";
import { parseSubmissions, submissionsUrl, padCik } from "../src/sec/submissions.ts";
import { parseCover, parseInfoTable, totalCheck, valueUnitFor } from "../src/sec/form13f.ts";

const DRY = process.argv.includes("--dry-run");
const QUARTERS = Number(process.argv.find((a: string) => a.startsWith("--quarters="))?.split("=")[1] ?? 9);
const MAX_ROWS = 60_000; // garde-fou sous le quota gratuit D1 (100 000 lignes écrites / jour)
const startedAt = new Date().toISOString();
const runId = `sync-13f-${startedAt}`;

function d1(sql: string): any[] {
  const out = execFileSync("npx", ["wrangler", "d1", "execute", "iid", "--remote", "--json", "--command", sql], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
  return JSON.parse(out)[0].results;
}
const q = (v: unknown) => v === null || v === undefined ? "NULL" : typeof v === "number" ? (Number.isFinite(v) ? String(v) : "NULL") : `'${String(v).replace(/'/g, "''")}'`;
const log = (m: string) => { console.log(m); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, m + "\n"); };

const cutoff = (() => { const d = new Date(); d.setUTCMonth(d.getUTCMonth() - 3 * QUARTERS); return d.toISOString().slice(0, 10); })();
const sec = createSecClient({ userAgent: process.env.SEC_USER_AGENT ?? "" });

const filers = d1(`SELECT f.cik, f.investor_id, f.legal_name FROM investor_filers f JOIN investors i ON i.id = f.investor_id
  WHERE i.in_universe = 1 AND f.role = 'primary' AND f.verification_status = 'verified' ORDER BY f.investor_id`);
const known = new Map(d1(`SELECT accession_number, parse_status FROM filings`).map((r: any) => [r.accession_number, r.parse_status]));
log(`## Synchro 13F — ${startedAt}\n\n${filers.length} déclarants · ${known.size} dépôts déjà en base · périodes ≥ ${cutoff}`);

const sql: string[] = [];
let seen = 0, inserted = 0, errors = 0, rows = 0, latestPeriod = "";
const problems: string[] = [];

outer: for (const f of filers) {
  let subs;
  try { subs = parseSubmissions(await sec.getJson(submissionsUrl(f.cik)), f.cik); }
  catch (e) { errors++; problems.push(`${f.investor_id} : submissions — ${(e as Error).message}`); continue; }
  const targets = subs.filings_13f.filter((x) => (x.form_type === "13F-HR" || x.form_type === "13F-HR/A") && (x.report_period ?? "") >= cutoff);
  for (const t of targets) {
    seen++;
    if (known.get(t.accession_number) === "parsed") continue;
    if (rows >= MAX_ROWS) { problems.push(`Garde-fou atteint (${MAX_ROWS} lignes) : suite au prochain passage.`); break outer; }
    const cikInt = Number(padCik(f.cik));
    const base = `https://www.sec.gov/Archives/edgar/data/${cikInt}/${t.accession_number.replace(/-/g, "")}`;
    const retrieved = new Date().toISOString();
    try {
      const idx = await sec.getJson<{ directory: { item: { name: string }[] } }>(`${base}/index.json`);
      const names = idx.directory.item.map((i) => i.name);
      const primary = names.find((n) => n.toLowerCase() === "primary_doc.xml");
      const tables = names.filter((n) => n.toLowerCase().endsWith(".xml") && n.toLowerCase() !== "primary_doc.xml");
      if (!primary || tables.length !== 1) throw new Error(`documents XML inattendus : ${names.filter((n) => n.endsWith(".xml")).join(", ") || "aucun"}`);
      const cover = parseCover(await sec.getText(`${base}/${encodeURIComponent(primary)}`));
      const holdings = parseInfoTable(await sec.getText(`${base}/${encodeURIComponent(tables[0])}`));
      const unit = valueUnitFor(t.filing_date);
      const check = totalCheck(holdings, cover.table_value_total);
      const period = t.report_period ?? cover.report_period;
      if (!period) throw new Error("période de rapport absente");
      if (cover.report_period && t.report_period && cover.report_period !== t.report_period) problems.push(`${t.accession_number} : période SEC ${t.report_period} ≠ page de garde ${cover.report_period} (SEC retenue)`);
      const warn = [check.ok === false ? `somme des lignes ${check.sum} ≠ total déclaré ${check.declared}` : null,
        t.form_type === "13F-HR/A" && !cover.amendment_type ? "type d'amendement non déclaré" : null].filter(Boolean).join(" ; ") || null;
      sql.push(`INSERT INTO filings (id, investor_id, cik, accession_number, form_type, filing_date, report_period, is_amendment, amendment_type, amendment_number, report_type, table_value_total, table_entry_total, value_unit, source_id, source_url, retrieved_at, parse_status, parse_error, primary_doc_url, info_table_url, total_check, filing_manager_name)
VALUES (${[t.accession_number, f.investor_id, padCik(f.cik), t.accession_number, t.form_type, t.filing_date, period, t.form_type.endsWith("/A") ? 1 : 0, cover.amendment_type, cover.amendment_number, cover.report_type, cover.table_value_total, cover.table_entry_total, unit, "sec_edgar_13f", t.index_url, retrieved, "parsed", warn, `${base}/${encodeURIComponent(primary)}`, `${base}/${encodeURIComponent(tables[0])}`, JSON.stringify(check), cover.filing_manager_name].map(q).join(", ")})
ON CONFLICT(accession_number) DO UPDATE SET parse_status='parsed', parse_error=excluded.parse_error, retrieved_at=excluded.retrieved_at, amendment_type=excluded.amendment_type, value_unit=excluded.value_unit, primary_doc_url=excluded.primary_doc_url, info_table_url=excluded.info_table_url, total_check=excluded.total_check, filing_manager_name=excluded.filing_manager_name, table_value_total=excluded.table_value_total, table_entry_total=excluded.table_entry_total, report_type=excluded.report_type;`);
      for (let i = 0; i < holdings.length; i += 40) {
        const chunk = holdings.slice(i, i + 40).map((h) => {
          const hash = createHash("sha256").update(JSON.stringify([t.accession_number, h])).digest("hex").slice(0, 32);
          return `(${[`${t.accession_number}:${h.ordinal}`, t.accession_number, h.cusip, h.figi, h.issuer_name, h.class_title, h.value_reported, unit, h.shares_or_principal, h.share_type, h.put_call, h.investment_discretion, h.other_manager, h.voting_sole, h.voting_shared, h.voting_none, hash].map(q).join(", ")})`;
        });
        sql.push(`INSERT OR IGNORE INTO holdings (id, filing_id, cusip, figi, issuer_name, class_title, value_reported, value_unit, shares_or_principal, share_type, put_call, investment_discretion, other_manager, voting_sole, voting_shared, voting_none, source_row_hash) VALUES\n${chunk.join(",\n")};`);
      }
      inserted++; rows += holdings.length; if (period > latestPeriod) latestPeriod = period;
      if (warn) problems.push(`${f.investor_id} ${t.accession_number} : ${warn}`);
    } catch (e) {
      errors++;
      const msg = (e as Error).message;
      problems.push(`${f.investor_id} ${t.accession_number} : ${msg}`);
      sql.push(`INSERT INTO filings (id, investor_id, cik, accession_number, form_type, filing_date, report_period, is_amendment, source_id, source_url, retrieved_at, parse_status, parse_error)
VALUES (${[t.accession_number, f.investor_id, padCik(f.cik), t.accession_number, t.form_type, t.filing_date, t.report_period ?? "inconnue", t.form_type.endsWith("/A") ? 1 : 0, "sec_edgar_13f", t.index_url, retrieved, "error", msg].map(q).join(", ")})
ON CONFLICT(accession_number) DO UPDATE SET parse_status='error', parse_error=excluded.parse_error, retrieved_at=excluded.retrieved_at;`);
    }
  }
}

const status = errors === 0 ? "success" : inserted > 0 || seen > 0 ? "partial" : "error";
sql.push(`UPDATE sources SET status = 'connected' WHERE id = 'sec_edgar_13f';`);
sql.push(`INSERT INTO sync_runs (id, source_id, job_name, started_at, finished_at, status, source_period, records_seen, records_inserted, records_updated, error_message) VALUES (${[runId, "sec_edgar_13f", "sync-13f", startedAt, new Date().toISOString(), status, latestPeriod || null, seen, inserted, rows, problems.length ? problems.slice(0, 20).join(" | ").slice(0, 1800) : null].map(q).join(", ")});`);

writeFileSync("sync-13f.sql", sql.join("\n"));
log(`\n- dépôts 13F récents vus : ${seen}\n- nouveaux dépôts traités : ${inserted} (${rows} lignes de positions)\n- erreurs : ${errors}\n- statut : **${status}**`);
if (problems.length) log(`\n### Points signalés\n${problems.map((p) => `- ${p}`).join("\n")}`);
if (DRY) { log("\n(--dry-run : rien n'est écrit en base)"); process.exit(0); }
execFileSync("npx", ["wrangler", "d1", "execute", "iid", "--remote", "--yes", "--file", "sync-13f.sql"], { stdio: "inherit" });
log("\nÉcriture D1 terminée.");
if (status === "error") process.exit(1);
