/**
 * Conviction des gérants suivis par émetteur (toutes classes d'actions réunies), calculée sur les positions 13F.
 * Entrée : positions agrégées par gérant (période courante et précédente), table CUSIP → clé d'émetteur.
 * Tout ce qui sort est « calculated ». « Sortie » = absente du dernier dépôt, ce qui ne prouve pas une vente.
 */
import type { Position } from "./portfolio";

export interface HolderLine {
  investor_id: string; name: string; weight: number; rank: number; value_usd: number;
  change: "nouvelle" | "renforcée" | "allégée" | "inchangée"; shares_delta_pct: number | null; previous_weight: number | null;
}
export interface Conviction {
  period: string; previous_period: string | null;
  holders: HolderLine[];                       // poids ≥ seuil
  small_holders: HolderLine[];                 // positions symboliques (< seuil)
  exited: { investor_id: string; name: string; previous_weight: number }[];
}
export interface ConvictionSummary {
  period: string; holders_n: number; holders_all: number; top10_n: number; avg_weight: number | null; max_weight: number | null;
  new_n: number; added_n: number; reduced_n: number; exited_n: number; total_value_usd: number;
}

type Book = { name: string; cur: Position[]; prev: Position[] | null };

/** Positions actions (hors options et obligations) regroupées par clé d'émetteur. */
function byIssuer(positions: Position[], keyOf: (cusip: string) => string | null) {
  const eq = positions.filter((p) => !p.put_call && p.share_type !== "PRN");
  const m = new Map<string, { weight: number; value: number; shares: number; rank: number }>();
  eq.forEach((p, i) => {
    const k = keyOf(p.cusip);
    if (!k) return;
    const e = m.get(k) ?? { weight: 0, value: 0, shares: 0, rank: i + 1 };
    e.weight += p.weight ?? 0; e.value += p.value_usd ?? 0; e.shares += p.shares ?? 0; e.rank = Math.min(e.rank, i + 1);
    m.set(k, e);
  });
  return m;
}

export function computeConviction(books: Map<string, Book>, keyOf: (cusip: string) => string | null, period: string, previousPeriod: string | null, minWeight = 0.01): Map<string, Conviction> {
  const out = new Map<string, Conviction>();
  const get = (k: string) => { let c = out.get(k); if (!c) { c = { period, previous_period: previousPeriod, holders: [], small_holders: [], exited: [] }; out.set(k, c); } return c; };
  for (const [invId, b] of books) {
    const cur = byIssuer(b.cur, keyOf);
    const prev = b.prev ? byIssuer(b.prev, keyOf) : null;
    for (const [k, e] of cur) {
      const p = prev?.get(k);
      const delta = p && p.shares > 0 ? e.shares / p.shares - 1 : null;
      const change: HolderLine["change"] = !prev ? "inchangée" : !p ? "nouvelle" : delta === null ? "inchangée" : delta > 0.01 ? "renforcée" : delta < -0.01 ? "allégée" : "inchangée";
      const line: HolderLine = { investor_id: invId, name: b.name, weight: e.weight, rank: e.rank, value_usd: e.value, change: prev ? change : "inchangée", shares_delta_pct: delta, previous_weight: p?.weight ?? null };
      (e.weight >= minWeight ? get(k).holders : get(k).small_holders).push(line);
    }
    if (prev) for (const [k, p] of prev) if (!cur.has(k) && p.weight >= minWeight) get(k).exited.push({ investor_id: invId, name: b.name, previous_weight: p.weight });
  }
  for (const c of out.values()) { c.holders.sort((a, b) => b.weight - a.weight); c.small_holders.sort((a, b) => b.weight - a.weight); }
  return out;
}

export function summarize(c: Conviction): ConvictionSummary {
  const h = c.holders;
  return {
    period: c.period, holders_n: h.length, holders_all: h.length + c.small_holders.length, top10_n: h.filter((x) => x.rank <= 10).length,
    avg_weight: h.length ? h.reduce((s, x) => s + x.weight, 0) / h.length : null, max_weight: h.length ? h[0].weight : null,
    new_n: h.filter((x) => x.change === "nouvelle").length, added_n: h.filter((x) => x.change === "renforcée").length,
    reduced_n: h.filter((x) => x.change === "allégée").length, exited_n: c.exited.length,
    total_value_usd: [...h, ...c.small_holders].reduce((s, x) => s + x.value_usd, 0),
  };
}
