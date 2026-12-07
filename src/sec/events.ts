/** Dépôts récents d'un émetteur (submissions SEC) et libellés des items 8-K. */

export const EVENT_FORMS = new Set(["8-K", "8-K/A", "10-Q", "10-K", "10-K/A", "20-F", "40-F", "6-K", "DEF 14A"]);

export const ITEM_LABELS: Record<string, string> = {
  "1.01": "Accord important", "1.02": "Fin d'un accord important", "1.03": "Faillite ou mise sous administration",
  "2.01": "Acquisition ou cession d'actifs", "2.02": "Résultats et situation financière", "2.03": "Nouvelle obligation financière",
  "2.05": "Coûts de restructuration", "2.06": "Dépréciations importantes", "3.01": "Avis de radiation de cotation",
  "3.02": "Émission d'actions non enregistrée", "3.03": "Modification des droits des actionnaires", "4.01": "Changement de commissaire aux comptes",
  "4.02": "Comptes antérieurs à ne plus utiliser", "5.01": "Changement de contrôle", "5.02": "Départ ou nomination de dirigeants",
  "5.03": "Modification des statuts", "5.07": "Vote des actionnaires", "7.01": "Communication Reg FD", "8.01": "Autres événements",
  "9.01": "États financiers et pièces jointes",
};

export const FORM_LABELS: Record<string, string> = {
  "10-K": "Rapport annuel", "10-K/A": "Rapport annuel (amendé)", "10-Q": "Rapport trimestriel", "20-F": "Rapport annuel (émetteur étranger)",
  "40-F": "Rapport annuel (émetteur canadien)", "6-K": "Communication (émetteur étranger)", "DEF 14A": "Convocation à l'assemblée (proxy)",
  "8-K": "Événement important", "8-K/A": "Événement important (amendé)",
};

export interface SecEvent { accession_number: string; cik: string; form: string; filing_date: string; report_date: string | null; items: string | null; description: string | null; url: string }

export interface IssuerProfile { cik: string; name: string; tickers: string[]; exchanges: string[]; sic: string | null; sic_description: string | null; fiscal_year_end: string | null }

type Recent = { accessionNumber: string[]; filingDate: string[]; reportDate?: string[]; form: string[]; primaryDocument?: string[]; primaryDocDescription?: string[]; items?: string[] };

export function parseIssuerSubmissions(j: any, cik10: string, sinceIso: string, maxEvents = 25): { profile: IssuerProfile; events: SecEvent[]; lastReport: string | null } {
  const r: Recent = j?.filings?.recent ?? { accessionNumber: [], filingDate: [], form: [] };
  const cikInt = Number(cik10);
  const events: SecEvent[] = [];
  let lastReport: string | null = null;
  for (let i = 0; i < r.accessionNumber.length; i++) {
    const form = r.form[i];
    if (!lastReport && ["10-K", "10-Q", "20-F", "40-F", "10-K/A"].includes(form)) lastReport = r.accessionNumber[i];
    if (!EVENT_FORMS.has(form) || r.filingDate[i] < sinceIso || events.length >= maxEvents) continue;
    const acc = r.accessionNumber[i];
    const doc = r.primaryDocument?.[i];
    events.push({
      accession_number: acc, cik: cik10, form, filing_date: r.filingDate[i], report_date: r.reportDate?.[i] || null,
      items: r.items?.[i] || null, description: r.primaryDocDescription?.[i] || null,
      url: doc ? `https://www.sec.gov/Archives/edgar/data/${cikInt}/${acc.replace(/-/g, "")}/${doc}` : `https://www.sec.gov/Archives/edgar/data/${cikInt}/${acc.replace(/-/g, "")}/`,
    });
  }
  return {
    profile: { cik: cik10, name: j?.name ?? "", tickers: j?.tickers ?? [], exchanges: j?.exchanges ?? [], sic: j?.sic ? String(j.sic) : null, sic_description: j?.sicDescription ?? null, fiscal_year_end: j?.fiscalYearEnd ?? null },
    events, lastReport,
  };
}

export const describeItems = (items: string | null) => (items ?? "").split(",").map((s) => s.trim()).filter(Boolean).map((i) => ITEM_LABELS[i] ?? `Item ${i}`);
