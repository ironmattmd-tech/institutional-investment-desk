/** Correspondance CUSIP → ticker via OpenFIGI (Bloomberg), et ticker → CIK via le fichier SEC company_tickers.json. */

export interface FigiRow { figi?: string; compositeFIGI?: string; ticker?: string; exchCode?: string; securityType?: string; securityType2?: string; name?: string; marketSector?: string }
export type FigiResult = { data?: FigiRow[]; warning?: string; error?: string };

export interface Mapping { cusip: string; ticker: string | null; figi: string | null; composite_figi: string | null; security_type: string | null; exch_code: string | null; map_status: "mapped" | "no_match" | "error"; map_note: string | null }

/** Format SEC/commun des tickers à classes : BRK/B → BRK-B. */
export const normTicker = (t: string) => t.trim().toUpperCase().replace(/[/.\s]+/g, "-");
/** Format Finnhub : BRK-B → BRK.B. */
export const finnhubSymbol = (t: string) => t.replace(/-/g, ".");

/** Codes de place Bloomberg des marchés US : composite « US » et places « Ux » (UN NYSE, UW/UQ Nasdaq, UA, UP, UV…). */
const US_EXCH = /^U[A-Z]$/;

/** usOnly : n'accepte qu'une cotation US (évite de prendre le ticker d'une autre place, homonyme d'un ticker US). */
export function interpretFigi(cusip: string, r: FigiResult | undefined, usOnly = false): Mapping {
  const base = { cusip, ticker: null, figi: null, composite_figi: null, security_type: null, exch_code: null };
  if (!r) return { ...base, map_status: "error", map_note: "réponse absente" };
  if (r.error) return { ...base, map_status: "error", map_note: r.error };
  const rows = r.data ?? [];
  if (!rows.length) return { ...base, map_status: "no_match", map_note: r.warning ?? "aucune correspondance" };
  // Ligne composite US de préférence (exchCode "US"), sinon première ligne actions.
  const row = rows.find((x) => x.exchCode === "US" && x.ticker)
    ?? (usOnly ? rows.find((x) => US_EXCH.test(x.exchCode ?? "") && x.ticker) : rows.find((x) => x.marketSector === "Equity" && x.ticker) ?? rows[0]);
  if (!row) return { ...base, map_status: "no_match", map_note: `${rows.length} ligne(s) hors marchés US` };
  return {
    cusip, ticker: row.ticker ? normTicker(row.ticker) : null, figi: row.figi ?? null, composite_figi: row.compositeFIGI ?? null,
    security_type: row.securityType2 ?? row.securityType ?? null, exch_code: row.exchCode ?? null,
    map_status: row.ticker ? "mapped" : "no_match", map_note: rows.length > 1 ? `${rows.length} lignes, ${row.exchCode ?? "?"} retenue` : null,
  };
}

/** company_tickers.json : {"0":{"cik_str":320193,"ticker":"AAPL","title":"Apple Inc."}, …} → ticker → CIK (10 chiffres). */
export function tickerIndex(j: Record<string, { cik_str: number; ticker: string; title: string }>): Map<string, { cik: string; title: string }> {
  const m = new Map<string, { cik: string; title: string }>();
  for (const v of Object.values(j)) m.set(normTicker(v.ticker), { cik: String(v.cik_str).padStart(10, "0"), title: v.title });
  return m;
}
