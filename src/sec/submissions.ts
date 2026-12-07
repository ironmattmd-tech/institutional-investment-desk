/**
 * Lecture du JSON « submissions » de data.sec.gov (un fichier par CIK) et extraction des dépôts 13F.
 * Structure documentée : https://www.sec.gov/edgar/sec-api-documentation
 * `filings.recent` contient des tableaux parallèles (accessionNumber[i], form[i], filingDate[i]...).
 * Les dépôts plus anciens sont dans `filings.files` (fichiers paginés) : non lus ici, signalés.
 */

export const FORMS_13F = ["13F-HR", "13F-HR/A", "13F-NT", "13F-NT/A"] as const;
export type Form13F = (typeof FORMS_13F)[number];

export interface Filing13F {
  accession_number: string;
  form_type: Form13F;
  filing_date: string;
  report_period: string | null;
  primary_document: string | null;
  index_url: string;
}

export interface SubmissionsSummary {
  cik: string;
  entity_name: string | null;
  former_names: string[];
  filings_13f: Filing13F[];
  has_older_pages: boolean;
}

export function padCik(cik: string | number): string {
  const digits = String(cik).replace(/\D/g, "");
  if (!digits || digits.length > 10) throw new Error(`CIK invalide : ${cik}`);
  return digits.padStart(10, "0");
}

export const submissionsUrl = (cik: string | number) => `https://data.sec.gov/submissions/CIK${padCik(cik)}.json`;

export function filingIndexUrl(cik: string | number, accession: string): string {
  const plain = accession.replace(/-/g, "");
  return `https://www.sec.gov/Archives/edgar/data/${Number(padCik(cik))}/${plain}/${accession}-index.html`;
}

type Recent = Record<string, unknown[] | undefined>;

export function parseSubmissions(raw: unknown, expectedCik?: string): SubmissionsSummary {
  const j = raw as { cik?: string | number; name?: string; formerNames?: { name?: string }[]; filings?: { recent?: Recent; files?: unknown[] } };
  if (!j || typeof j !== "object" || !j.filings?.recent) {
    throw new Error("Réponse SEC inattendue : champ filings.recent absent.");
  }
  const cik = padCik(j.cik ?? expectedCik ?? "");
  if (expectedCik && cik !== padCik(expectedCik)) {
    throw new Error(`CIK de la réponse (${cik}) différent du CIK demandé (${padCik(expectedCik)}).`);
  }
  const r = j.filings.recent;
  const col = (k: string) => (Array.isArray(r[k]) ? (r[k] as unknown[]) : []);
  const acc = col("accessionNumber"), form = col("form"), fdate = col("filingDate"), rdate = col("reportDate"), doc = col("primaryDocument");
  if (acc.length !== form.length || acc.length !== fdate.length) {
    throw new Error("Réponse SEC incohérente : tableaux filings.recent de longueurs différentes.");
  }
  const filings: Filing13F[] = [];
  for (let i = 0; i < acc.length; i++) {
    const f = String(form[i]);
    if (!(FORMS_13F as readonly string[]).includes(f)) continue;
    const a = String(acc[i]);
    filings.push({
      accession_number: a,
      form_type: f as Form13F,
      filing_date: String(fdate[i]),
      report_period: rdate[i] ? String(rdate[i]) : null, // jamais inventé : null si absent
      primary_document: doc[i] ? String(doc[i]) : null,
      index_url: filingIndexUrl(cik, a),
    });
  }
  filings.sort((x, y) => y.filing_date.localeCompare(x.filing_date) || y.accession_number.localeCompare(x.accession_number));
  return {
    cik,
    entity_name: j.name ?? null,
    former_names: (j.formerNames ?? []).map((n) => String(n.name ?? "")).filter(Boolean),
    filings_13f: filings,
    has_older_pages: Array.isArray(j.filings.files) && j.filings.files.length > 0,
  };
}

/** Normalisation de nom pour comparaison (pas pour affichage). */
export function normName(s: string): string {
  return s.toUpperCase().replace(/\./g, "").replace(/[^A-Z0-9]+/g, " ").replace(/\b(LLC|LP|L P|INC|LTD|LLP|CORP|ET AL|MA|TN)\b/g, " ").replace(/\s+/g, " ").trim();
}
