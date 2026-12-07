import type { Env } from "../env";
import { error, json } from "../http";
import { aggregate, diff, resolveActiveFilings, type FilingRec, type HoldingRec } from "../portfolio";

const FILING_COLS = "accession_number, form_type, filing_date, report_period, amendment_type, parse_status, source_url, info_table_url, parse_error, investor_id";

async function holdingsFor(env: Env, accessions: string[]): Promise<HoldingRec[]> {
  if (!accessions.length) return [];
  const out: HoldingRec[] = [];
  for (let i = 0; i < accessions.length; i += 90) {
    const ids = accessions.slice(i, i + 90);
    const { results } = await env.DB.prepare(
      `SELECT filing_id, cusip, issuer_name, class_title, value_reported, value_unit, shares_or_principal, share_type, put_call
       FROM holdings WHERE filing_id IN (${ids.map(() => "?").join(",")})`,
    ).bind(...ids).all<HoldingRec>();
    out.push(...results);
  }
  return out;
}

/** GET /api/v1/investors/:id/portfolio?period=AAAA-MM-JJ */
export async function portfolio(env: Env, req: Request, id: string): Promise<Response> {
  const inv = await env.DB.prepare("SELECT id, display_name, manager_name, strategy_family, strategy_description, in_universe, universe_note FROM investors WHERE id = ?").bind(id).first();
  if (!inv) return error(404, "not_found", `Investisseur inconnu : ${id}`);
  const { results: filings } = await env.DB.prepare(`SELECT ${FILING_COLS} FROM filings WHERE investor_id = ? ORDER BY report_period DESC, filing_date DESC`).bind(id).all<FilingRec & Record<string, string>>();
  const periods = [...new Set(filings.filter((f) => f.parse_status === "parsed").map((f) => f.report_period))].sort().reverse();
  if (!periods.length) return json({ investor: inv, periods: [], period: null, positions: [], notice: "Aucun dépôt 13F collecté pour cet investisseur." });

  const asked = new URL(req.url).searchParams.get("period");
  if (asked && !periods.includes(asked)) return error(404, "period_not_found", `Aucun dépôt pour la période ${asked}.`);
  const period = asked ?? periods[0];
  const prevPeriod = periods.find((p) => p < period) ?? null;

  const cur = resolveActiveFilings(filings.filter((f) => f.report_period === period));
  const prev = prevPeriod ? resolveActiveFilings(filings.filter((f) => f.report_period === prevPeriod)) : null;
  const rows = await holdingsFor(env, [...cur.active, ...(prev?.active ?? [])]);
  const a = aggregate(rows.filter((r) => cur.active.includes(r.filing_id)));
  const b = prev ? aggregate(rows.filter((r) => prev.active.includes(r.filing_id))) : null;
  const changes = diff(a.positions, b?.positions ?? null);
  const prevByKey = new Map((b?.positions ?? []).map((p) => [p.key, p]));

  const positions = a.positions.map((p, i) => ({
    rank: p.put_call ? null : a.positions.filter((x) => !x.put_call).indexOf(p) + 1,
    cusip: p.cusip, issuer_name: p.issuer_name, class_title: p.class_title, share_type: p.share_type, put_call: p.put_call,
    value_usd: p.value_usd, weight: p.weight, shares: p.shares, incomplete: p.incomplete,
    ...changes.get(p.key),
    previous_weight: prevByKey.get(p.key)?.weight ?? null,
  }));
  const exited = [...changes.entries()].filter(([, c]) => c.change === "absente du dépôt").map(([k, c]) => {
    const o = prevByKey.get(k)!;
    return { cusip: o.cusip, issuer_name: o.issuer_name, class_title: o.class_title, put_call: o.put_call, previous_shares: o.shares, previous_weight: o.weight, ...c };
  });
  const used = filings.filter((f) => cur.active.includes(f.accession_number));
  return json({
    investor: inv,
    periods,
    period,
    previous_period: prevPeriod,
    filings: used.map((f) => ({ accession_number: f.accession_number, form_type: f.form_type, filing_date: f.filing_date, amendment_type: f.amendment_type, source_url: f.source_url, info_table_url: f.info_table_url, warning: f.parse_error })),
    totals: { positions: positions.filter((p) => !p.put_call).length, equity_value_usd: a.equity_total_usd, options_notional_usd: a.options_notional_usd, top10_weight: positions.filter((p) => !p.put_call).slice(0, 10).reduce((s, p) => s + (p.weight ?? 0), 0) },
    positions,
    absent_from_filing: exited,
    warnings: [...cur.warnings, ...(prev?.warnings ?? [])],
    data_status: { positions: "reported", value_usd: "calculated (unité déclarée convertie)", weight: "calculated (part des positions hors options)", change: "calculated (comparaison des quantités)" },
    notice: "Périmètre 13F uniquement (positions longues US déclarables), publié jusqu'à 45 jours après la fin du trimestre. « Absente du dépôt » ne prouve pas une vente.",
  });
}

/** GET /api/v1/smart-money?period=AAAA-MM-JJ&min=2 */
export async function smartMoney(env: Env, req: Request): Promise<Response> {
  const url = new URL(req.url);
  const min = Math.max(1, Math.min(10, Number(url.searchParams.get("min") ?? 2) || 2));
  // Poids minimal pour compter un gérant : une position symbolique n'est pas une conviction.
  const minWeight = Math.max(0, Math.min(0.5, Number(url.searchParams.get("min_weight") ?? 0.01)));
  const { results: universe } = await env.DB.prepare("SELECT id, display_name FROM investors WHERE in_universe = 1").all<{ id: string; display_name: string }>();
  const names = new Map(universe.map((u) => [u.id, u.display_name]));
  const { results: cover } = await env.DB.prepare(
    "SELECT report_period, COUNT(DISTINCT investor_id) n FROM filings WHERE parse_status = 'parsed' AND investor_id IN (SELECT id FROM investors WHERE in_universe = 1) GROUP BY report_period ORDER BY report_period DESC",
  ).all<{ report_period: string; n: number }>();
  if (!cover.length) return json({ period: null, rows: [], notice: "Aucun dépôt collecté." });
  const asked = url.searchParams.get("period");
  const period = asked ?? (cover.find((c) => c.n >= universe.length / 2) ?? cover[0]).report_period;
  const coverage = cover.find((c) => c.report_period === period)?.n ?? 0;

  const { results: filings } = await env.DB.prepare(`SELECT ${FILING_COLS} FROM filings WHERE report_period = ?`).bind(period).all<FilingRec & { investor_id: string }>();
  const byInv = new Map<string, FilingRec[]>();
  for (const f of filings) if (names.has(f.investor_id)) byInv.set(f.investor_id, [...(byInv.get(f.investor_id) ?? []), f]);
  const activeByInv = new Map([...byInv].map(([k, v]) => [k, resolveActiveFilings(v).active]));
  const rows = await holdingsFor(env, [...activeByInv.values()].flat());

  // Regroupement par émetteur : les 6 premiers caractères du CUSIP identifient l'émetteur (classes A/C réunies).
  type Holder = { investor_id: string; name: string; weight: number; rank: number; value_usd: number; classes: string[] };
  const groups = new Map<string, { issuer_cusip6: string; issuer_name: string; cusips: Set<string>; holders: Holder[]; below_threshold: { investor_id: string; name: string; weight: number }[] }>();
  for (const [invId, acc] of activeByInv) {
    const agg = aggregate(rows.filter((r) => acc.includes(r.filing_id)));
    const eq = agg.positions.filter((p) => !p.put_call && p.share_type !== "PRN");
    const byIssuer = new Map<string, { name: string; weight: number; value: number; best: number; cusips: string[]; classes: string[] }>();
    eq.forEach((p, i) => {
      const k = p.cusip.slice(0, 6);
      const e = byIssuer.get(k) ?? { name: p.issuer_name, weight: 0, value: 0, best: i + 1, cusips: [], classes: [] };
      e.weight += p.weight ?? 0; e.value += p.value_usd ?? 0; e.best = Math.min(e.best, i + 1); e.cusips.push(p.cusip); e.classes.push(p.class_title ?? "");
      byIssuer.set(k, e);
    });
    for (const [k, e] of byIssuer) {
      if (!groups.has(k)) groups.set(k, { issuer_cusip6: k, issuer_name: e.name, cusips: new Set(), holders: [], below_threshold: [] });
      const g = groups.get(k)!;
      e.cusips.forEach((c) => g.cusips.add(c));
      if (e.weight >= minWeight) g.holders.push({ investor_id: invId, name: names.get(invId)!, weight: e.weight, rank: e.best, value_usd: e.value, classes: e.classes });
      else g.below_threshold.push({ investor_id: invId, name: names.get(invId)!, weight: e.weight });
    }
  }
  const out = [...groups.values()].filter((g) => g.holders.length >= min).map((g) => ({
    issuer_cusip6: g.issuer_cusip6, issuer_name: g.issuer_name, cusips: [...g.cusips],
    holder_count: g.holders.length,
    top10_holders: g.holders.filter((h) => h.rank <= 10).length,
    avg_weight: g.holders.reduce((s, h) => s + h.weight, 0) / g.holders.length,
    holders: g.holders.sort((x, y) => y.weight - x.weight),
    below_threshold: g.below_threshold,
  })).sort((x, y) => y.holder_count - x.holder_count || y.top10_holders - x.top10_holders || y.avg_weight - x.avg_weight);

  return json({
    period, periods: cover.map((c) => ({ period: c.report_period, investors: c.n })), investors_with_filing: coverage, universe_size: universe.length, min_holders: min, min_weight: minWeight,
    count: out.length, rows: out.slice(0, 200),
    notice: "Convergence = nombre de gérants uniques de l'univers détenant l'émetteur (toutes classes d'actions réunies, hors options et obligations) avec un poids d'au moins min_weight, pour la même période. Ce n'est pas un signal d'achat : données retardées, périmètre 13F seulement.",
  });
}
