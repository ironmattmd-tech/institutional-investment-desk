/**
 * Calculs de portefeuille 13F, purs et testés.
 * Données « reported » en entrée (lignes SEC) ; tout ce qui sort ici est « calculated ».
 */

export interface FilingRec {
  accession_number: string;
  form_type: string;
  filing_date: string;
  report_period: string;
  amendment_type: string | null;
  parse_status: string;
}

export interface HoldingRec {
  filing_id: string;
  cusip: string;
  issuer_name: string;
  class_title: string | null;
  value_reported: number | null;
  value_unit: "USD" | "USD_THOUSANDS";
  shares_or_principal: number | null;
  share_type: string | null;
  put_call: string | null;
}

/**
 * Dépôts actifs pour une période : un 13F-HR posé comme base ; une RESTATEMENT remplace tout ;
 * une NEW HOLDINGS s'ajoute. Ordre : date de dépôt puis numéro d'accession.
 */
export function resolveActiveFilings(filings: FilingRec[]): { active: string[]; warnings: string[] } {
  const sorted = [...filings].sort((a, b) => a.filing_date.localeCompare(b.filing_date) || a.accession_number.localeCompare(b.accession_number));
  let active: string[] = [];
  const warnings: string[] = [];
  for (const f of sorted) {
    if (f.parse_status !== "parsed") {
      warnings.push(`Dépôt ${f.accession_number} non exploité (statut ${f.parse_status}).`);
      continue;
    }
    if (f.form_type === "13F-HR") {
      if (active.length) warnings.push(`Plusieurs 13F-HR pour la période : ${f.accession_number} remplace les précédents.`);
      active = [f.accession_number];
    } else if (f.form_type === "13F-HR/A") {
      if (f.amendment_type === "RESTATEMENT") active = [f.accession_number];
      else if (f.amendment_type === "NEW HOLDINGS") active.push(f.accession_number);
      else warnings.push(`Amendement ${f.accession_number} de type non déclaré : ignoré.`);
    }
  }
  return { active, warnings };
}

export const usd = (h: Pick<HoldingRec, "value_reported" | "value_unit">): number | null =>
  h.value_reported === null ? null : h.value_unit === "USD_THOUSANDS" ? h.value_reported * 1000 : h.value_reported;

export interface Position {
  key: string;
  cusip: string;
  issuer_name: string;
  class_title: string | null;
  share_type: string | null;
  put_call: string | null;
  value_usd: number | null;
  shares: number | null;
  weight: number | null; // part de la valeur des positions hors options
  incomplete: boolean;
}

/**
 * Certains déclarants (ex. Baupost, Duquesne) déclarent encore en milliers de dollars après le
 * passage au dollar de 2023. On le détecte par dépôt : si le prix implicite médian (valeur / actions)
 * des lignes en actions est sous 1 $, l'unité réelle est le millier.
 */
export function thousandsFilings(holdings: HoldingRec[]): Set<string> {
  const px = new Map<string, number[]>();
  for (const h of holdings) {
    if (h.value_unit !== "USD" || h.share_type !== "SH" || h.put_call || !h.value_reported || !h.shares_or_principal) continue;
    (px.get(h.filing_id) ?? px.set(h.filing_id, []).get(h.filing_id)!).push(h.value_reported / h.shares_or_principal);
  }
  const out = new Set<string>();
  for (const [f, a] of px) { a.sort((x, y) => x - y); if (a.length >= 3 && a[a.length >> 1] < 1) out.add(f); }
  return out;
}

/** Agrège les lignes (plusieurs lignes par titre selon discrétion / autres gérants). */
export function aggregate(holdings: HoldingRec[]): { positions: Position[]; equity_total_usd: number; options_notional_usd: number } {
  const map = new Map<string, Position>();
  const k = thousandsFilings(holdings);
  for (const h0 of holdings) {
    const h = k.has(h0.filing_id) ? { ...h0, value_unit: "USD_THOUSANDS" as const } : h0;
    const key = [h.cusip, h.share_type ?? "", h.put_call ?? ""].join("|");
    let p = map.get(key);
    if (!p) {
      p = { key, cusip: h.cusip, issuer_name: h.issuer_name, class_title: h.class_title, share_type: h.share_type, put_call: h.put_call, value_usd: 0, shares: 0, weight: null, incomplete: false };
      map.set(key, p);
    }
    const v = usd(h);
    if (v === null) p.incomplete = true; else p.value_usd = (p.value_usd ?? 0) + v;
    if (h.shares_or_principal === null) p.incomplete = true; else p.shares = (p.shares ?? 0) + h.shares_or_principal;
  }
  const positions = [...map.values()];
  const equity_total_usd = positions.filter((p) => !p.put_call).reduce((a, p) => a + (p.value_usd ?? 0), 0);
  const options_notional_usd = positions.filter((p) => p.put_call).reduce((a, p) => a + (p.value_usd ?? 0), 0);
  for (const p of positions) p.weight = !p.put_call && equity_total_usd > 0 && p.value_usd !== null ? p.value_usd / equity_total_usd : null;
  positions.sort((a, b) => (b.value_usd ?? -1) - (a.value_usd ?? -1));
  return { positions, equity_total_usd, options_notional_usd };
}

export type ChangeKind = "nouvelle" | "renforcée" | "allégée" | "inchangée" | "absente du dépôt";

/** Variation entre deux périodes, sur les quantités (pas sur la valeur, qui bouge avec le cours). */
export function diff(current: Position[], previous: Position[] | null): Map<string, { change: ChangeKind | null; shares_delta: number | null; shares_delta_pct: number | null }> {
  const out = new Map<string, { change: ChangeKind | null; shares_delta: number | null; shares_delta_pct: number | null }>();
  if (!previous) {
    for (const p of current) out.set(p.key, { change: null, shares_delta: null, shares_delta_pct: null });
    return out;
  }
  const prev = new Map(previous.map((p) => [p.key, p]));
  for (const p of current) {
    const o = prev.get(p.key);
    if (!o) { out.set(p.key, { change: "nouvelle", shares_delta: p.shares, shares_delta_pct: null }); continue; }
    if (p.shares === null || o.shares === null) { out.set(p.key, { change: null, shares_delta: null, shares_delta_pct: null }); continue; }
    const d = p.shares - o.shares;
    const pct = o.shares ? d / o.shares : null;
    const kind: ChangeKind = Math.abs(d) < 1e-9 ? "inchangée" : d > 0 ? "renforcée" : "allégée";
    out.set(p.key, { change: kind, shares_delta: d, shares_delta_pct: pct });
  }
  for (const [k, o] of prev) if (!current.some((p) => p.key === k)) out.set(k, { change: "absente du dépôt", shares_delta: o.shares === null ? null : -o.shares, shares_delta_pct: -1 });
  return out;
}

/** Trimestre précédent (fin de période). */
export function previousQuarterEnd(period: string): string {
  const [y, m] = period.split("-").map(Number);
  const pm = m - 3 <= 0 ? m + 9 : m - 3;
  const py = m - 3 <= 0 ? y - 1 : y;
  const last = new Date(Date.UTC(py, pm, 0)).getUTCDate();
  return `${py}-${String(pm).padStart(2, "0")}-${String(last).padStart(2, "0")}`;
}
