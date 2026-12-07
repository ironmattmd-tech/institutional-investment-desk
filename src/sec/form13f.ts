/**
 * Parsing des documents XML d'un dépôt 13F (EDGAR XML Technical Specification) :
 * - primary_doc.xml : page de garde + page de résumé (type de rapport, amendement, totaux) ;
 * - information table : une entrée <infoTable> par ligne de position.
 * Parser volontairement minimal (pas de dépendance) : préfixes d'espace de noms retirés, entités décodées.
 * Aucune valeur n'est inventée : un champ absent ou illisible vaut null.
 */

export interface CoverInfo {
  submission_type: string | null;
  report_period: string | null; // AAAA-MM-JJ
  is_amendment: boolean;
  amendment_type: "RESTATEMENT" | "NEW HOLDINGS" | null;
  amendment_number: string | null;
  report_type: string | null;
  table_entry_total: number | null;
  table_value_total: number | null;
  filing_manager_name: string | null;
}

export interface HoldingRow {
  ordinal: number;
  issuer_name: string;
  class_title: string | null;
  cusip: string;
  figi: string | null;
  value_reported: number | null;
  shares_or_principal: number | null;
  share_type: "SH" | "PRN" | null;
  put_call: "PUT" | "CALL" | null;
  investment_discretion: string | null;
  other_manager: string | null;
  voting_sole: number | null;
  voting_shared: number | null;
  voting_none: number | null;
}

const decode = (s: string) =>
  s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&")
    .trim();

/** Retire les préfixes d'espace de noms (ns1:infoTable → infoTable). */
export const stripNs = (xml: string) => xml.replace(/<(\/?)[A-Za-z_][\w.-]*:/g, "<$1");

function tag(block: string, name: string): string | null {
  const m = block.match(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, "i"));
  if (!m) return null;
  const v = decode(m[1]);
  return v === "" ? null : v;
}

function num(v: string | null): number | null {
  if (v === null) return null;
  const n = Number(v.replace(/[,\s]/g, ""));
  return Number.isFinite(n) ? n : null;
}

/** Date de période : la SEC l'écrit MM-DD-YYYY dans la page de garde. */
export function normPeriod(v: string | null): string | null {
  if (!v) return null;
  let m = v.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (m) return `${m[3]}-${m[1]}-${m[2]}`;
  m = v.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

export function parseCover(xmlRaw: string): CoverInfo {
  const xml = stripNs(xmlRaw);
  const amendRaw = (tag(xml, "amendmentType") ?? "").toUpperCase();
  return {
    submission_type: tag(xml, "submissionType"),
    report_period: normPeriod(tag(xml, "reportCalendarOrQuarter") ?? tag(xml, "periodOfReport")),
    is_amendment: (tag(xml, "isAmendment") ?? "").toLowerCase() === "true",
    amendment_type: amendRaw.includes("RESTATEMENT") ? "RESTATEMENT" : amendRaw.includes("NEW HOLDINGS") ? "NEW HOLDINGS" : null,
    amendment_number: tag(xml, "amendmentNo"),
    report_type: tag(xml, "reportType"),
    table_entry_total: num(tag(xml, "tableEntryTotal")),
    table_value_total: num(tag(xml, "tableValueTotal")),
    filing_manager_name: (() => { const fm = xml.match(/<filingManager\b[^>]*>([\s\S]*?)<\/filingManager>/i); return fm ? tag(fm[1], "name") : null; })(),
  };
}

export function parseInfoTable(xmlRaw: string): HoldingRow[] {
  const xml = stripNs(xmlRaw);
  const rows: HoldingRow[] = [];
  const re = /<infoTable\b[^>]*>([\s\S]*?)<\/infoTable>/gi;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(xml))) {
    const b = m[1];
    const cusip = tag(b, "cusip");
    const issuer = tag(b, "nameOfIssuer");
    if (!cusip || !issuer) throw new Error(`Ligne ${i + 1} : CUSIP ou émetteur manquant.`);
    const st = (tag(b, "sshPrnamtType") ?? "").toUpperCase();
    const pc = (tag(b, "putCall") ?? "").toUpperCase();
    const vote = b.match(/<votingAuthority\b[^>]*>([\s\S]*?)<\/votingAuthority>/i)?.[1] ?? "";
    rows.push({
      ordinal: i++,
      issuer_name: issuer,
      class_title: tag(b, "titleOfClass"),
      cusip: cusip.toUpperCase(),
      figi: tag(b, "figi"),
      value_reported: num(tag(b, "value")),
      shares_or_principal: num(tag(b, "sshPrnamt")),
      share_type: st === "SH" || st === "PRN" ? st : null,
      put_call: pc === "PUT" || pc === "CALL" ? pc : null,
      investment_discretion: tag(b, "investmentDiscretion"),
      other_manager: tag(b, "otherManager"),
      voting_sole: num(tag(vote, "Sole")),
      voting_shared: num(tag(vote, "Shared")),
      voting_none: num(tag(vote, "None")),
    });
  }
  return rows;
}

/** Règle SEC (Release 34-95148) : valeurs au dollar près pour les dépôts à partir du 2023-01-03, en milliers avant. */
export const valueUnitFor = (filingDate: string): "USD" | "USD_THOUSANDS" => (filingDate >= "2023-01-03" ? "USD" : "USD_THOUSANDS");

/** Contrôle de cohérence : somme des lignes vs total déclaré en page de résumé (même unité). */
export function totalCheck(rows: HoldingRow[], declared: number | null): { sum: number; declared: number | null; ok: boolean | null } {
  const sum = rows.reduce((a, r) => a + (r.value_reported ?? 0), 0);
  if (declared === null || declared === 0) return { sum, declared, ok: null };
  return { sum, declared, ok: Math.abs(sum - declared) / declared <= 0.01 };
}
