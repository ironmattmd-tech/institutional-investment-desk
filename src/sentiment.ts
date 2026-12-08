/**
 * Classification des actualités par un modèle de langage (Cloudflare Workers AI).
 * Sortie = INTERPRÉTATION automatique : sens (bullish / bearish / neutre) pour l'action concernée, et poids de l'information.
 * Le prompt fixe des critères explicites pour le poids, afin que la règle soit lisible et contestable.
 */

export type Direction = "bullish" | "bearish" | "neutre";
export type Impact = "négligeable" | "significative" | "importante";
export interface NewsItem { id: string; ticker: string; company: string; headline: string; summary: string | null }
export interface Classification { id: string; direction: Direction; impact: Impact; topic: string | null; rationale: string | null }

export const CLASSIFIER = "workers-ai:llama-3.3-70b-fp8-fast:v1";
export const MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

export const SYSTEM_PROMPT = `You are an equity research assistant. For each news item, judge its likely effect on the long-term value of the NAMED company's stock only (not the market, not other companies mentioned).

direction:
- "bullish": the facts reported are favourable to the named company (beat, raised guidance, contract won, upgrade, accretive deal, favourable ruling…).
- "bearish": unfavourable (miss, cut guidance, lawsuit or investigation, downgrade, lost customer, dilution, executive departure under pressure…).
- "neutre": mixed, purely descriptive, no new information, or the company is only mentioned in passing.

impact (how much the information can change the company's value or the thesis):
- "importante": quarterly results or guidance surprise, merger/acquisition involving the company, major regulatory or legal decision, CEO/CFO change, large capital operation (issuance, buyback, dividend change), loss or gain of a major customer, product approval/failure that is material to revenue.
- "significative": analyst rating or target change, notable product launch or contract, sector development that directly affects the company, activist or large investor stake disclosed.
- "négligeable": passing mention, lists ("top stocks to buy"), generic opinion or market commentary, price-move recap without a new cause, rumours without a named source, items about other companies.

Rules: judge only from the text given; never invent facts. If the headline is mostly about another company, use "neutre" and "négligeable".
Answer ONLY with a JSON array, one object per item, in the same order:
[{"i":0,"direction":"bullish|bearish|neutre","impact":"négligeable|significative|importante","topic":"résultats|guidance|analystes|M&A|juridique|réglementation|produit|contrat|dirigeants|capital|secteur|marché|autre","rationale":"max 15 mots, en français"}]`;

export function userPrompt(items: NewsItem[]): string {
  return items.map((n, i) => `#${i} — company: ${n.company} (${n.ticker})\nheadline: ${n.headline}${n.summary ? `\nsummary: ${n.summary.slice(0, 500)}` : ""}`).join("\n\n");
}

const DIRS = new Set(["bullish", "bearish", "neutre"]);
const IMPACTS = new Set(["négligeable", "significative", "importante"]);
const normImpact = (s: string) => s.toLowerCase().replace("negligeable", "négligeable").replace("negligible", "négligeable").replace("significant", "significative").replace("important", "importante").replace("importantee", "importante");
const normDir = (s: string) => { const v = s.toLowerCase(); return v === "neutral" ? "neutre" : v; };

/** Lit la réponse du modèle ; ignore les entrées invalides (elles resteront « non classées »). */
export function parseClassifications(text: string, items: NewsItem[]): Classification[] {
  const m = text.match(/\[[\s\S]*\]/);
  if (!m) return [];
  let arr: unknown;
  try { arr = JSON.parse(m[0]); } catch { return []; }
  if (!Array.isArray(arr)) return [];
  const out: Classification[] = [];
  for (const o of arr as Record<string, unknown>[]) {
    const i = Number(o?.i);
    if (!Number.isInteger(i) || !items[i]) continue;
    const direction = normDir(String(o.direction ?? "")), impact = normImpact(String(o.impact ?? ""));
    if (!DIRS.has(direction) || !IMPACTS.has(impact)) continue;
    out.push({ id: items[i].id, direction: direction as Direction, impact: impact as Impact,
      topic: o.topic ? String(o.topic).slice(0, 40) : null, rationale: o.rationale ? String(o.rationale).slice(0, 200) : null });
  }
  return out;
}

/** Points pour un solde de sentiment : importante 3, significative 1, négligeable 0 ; signe selon le sens. */
export const impactPoints = (impact: Impact | null | undefined) => (impact === "importante" ? 3 : impact === "significative" ? 1 : 0);
export const signedPoints = (direction: Direction | null | undefined, impact: Impact | null | undefined) =>
  direction === "bullish" ? impactPoints(impact) : direction === "bearish" ? -impactPoints(impact) : 0;
