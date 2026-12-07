/**
 * Vérifie chaque CIK candidat (data/cik_candidates.json) directement auprès de data.sec.gov.
 * N'écrit RIEN en base : produit un rapport (JSON + Markdown) à valider par l'utilisateur.
 * Usage : SEC_USER_AGENT="Nom email@domaine" npx tsx scripts/verify-ciks.ts [dossier_sortie]
 */
import { readFileSync, writeFileSync, mkdirSync, appendFileSync } from "node:fs";
import { createSecClient } from "../src/sec/client.ts";
import { parseSubmissions, submissionsUrl, normName, type SubmissionsSummary } from "../src/sec/submissions.ts";

interface Candidate { investor_id: string; cik: string; edgar_name: string; role: string; evidence_url: string; notes: string | null }

const outDir = process.argv[2] ?? "reports";
const today = new Date();
const monthsAgo = (iso: string) => (today.getTime() - Date.parse(iso)) / (30.44 * 86_400_000);

const { candidates } = JSON.parse(readFileSync("data/cik_candidates.json", "utf8")) as { candidates: Candidate[] };
const sec = createSecClient({ userAgent: process.env.SEC_USER_AGENT ?? "" });

const results = [];
for (const c of candidates) {
  const url = submissionsUrl(c.cik);
  let s: SubmissionsSummary | null = null, error: string | null = null;
  try { s = parseSubmissions(await sec.getJson(url), c.cik); } catch (e) { error = (e as Error).message; }
  const hr = s?.filings_13f.filter((f) => f.form_type === "13F-HR" || f.form_type === "13F-HR/A") ?? [];
  const latest = hr[0] ?? null;
  const nameMatch = s ? [s.entity_name ?? "", ...s.former_names].some((n) => normName(n) === normName(c.edgar_name)) : false;
  const checks = {
    fetched: !error,
    name_match: nameMatch,
    has_13f_hr: hr.length > 0,
    latest_13f_within_12_months: latest ? monthsAgo(latest.filing_date) <= 12 : false,
  };
  let proposed: string;
  if (error) proposed = "needs_review";
  else if (!checks.name_match) proposed = "ambiguous";
  else if (!checks.has_13f_hr) proposed = "no_13f";
  else if (!checks.latest_13f_within_12_months) proposed = "inactive";
  else proposed = "verified";
  results.push({
    ...c, source_url: url, retrieved_at: new Date().toISOString(), error,
    sec_entity_name: s?.entity_name ?? null, former_names: s?.former_names ?? [],
    count_13f_hr_recent: hr.length, latest_13f: latest, older_pages_not_read: s?.has_older_pages ?? null,
    checks, proposed_status: proposed,
  });
}

// Plusieurs CIK actifs pour un même investisseur → ambigu, décision humaine.
const byInv = new Map<string, typeof results>();
for (const r of results) byInv.set(r.investor_id, [...(byInv.get(r.investor_id) ?? []), r]);
for (const [, rs] of byInv) {
  const active = rs.filter((r) => r.proposed_status === "verified");
  if (active.length > 1) for (const r of active) r.proposed_status = "ambiguous";
}

mkdirSync(outDir, { recursive: true });
writeFileSync(`${outDir}/cik_verification.json`, JSON.stringify({ generated_at: today.toISOString(), user_agent_declared: true, results }, null, 2));
const counts = results.reduce<Record<string, number>>((a, r) => ((a[r.proposed_status] = (a[r.proposed_status] ?? 0) + 1), a), {});
const md = [
  `# Vérification des CIK candidats — ${today.toISOString()}`,
  "",
  `Source : data.sec.gov/submissions (lecture seule). Statut proposé = suggestion automatique, **à valider par l'utilisateur**.`,
  "",
  `Synthèse : ${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(" · ")}`,
  "",
  "| Investisseur | CIK | Nom attendu | Nom SEC | Dernier 13F-HR (dépôt / période) | Statut proposé | Remarque |",
  "|---|---|---|---|---|---|---|",
  ...results.map((r) => `| ${r.investor_id} | ${r.cik} | ${r.edgar_name} | ${r.sec_entity_name ?? "—"} | ${r.latest_13f ? `${r.latest_13f.filing_date} / ${r.latest_13f.report_period ?? "?"} (${r.latest_13f.form_type})` : "—"} | **${r.proposed_status}** | ${[r.error, r.notes].filter(Boolean).join(" ; ").replace(/\|/g, "/")} |`),
].join("\n");
writeFileSync(`${outDir}/cik_verification.md`, md + "\n");
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + "\n");
console.log(md);
if (results.every((r) => r.error)) { console.error("Aucune requête SEC n'a abouti."); process.exit(2); }
