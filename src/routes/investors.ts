import type { Env } from "../env";
import { json } from "../http";

interface Row {
  id: string; display_name: string; manager_name: string | null; strategy_family: string; strategy_description: string | null;
  tracking_status: string; in_universe: number; universe_note: string | null; data_status: string; provenance: string | null;
  cik: string | null; legal_name: string | null; role: string | null; verification_status: string | null;
  verification_source_url: string | null; verified_at: string | null; filer_notes: string | null;
}

/**
 * GET /api/v1/investors[?include=all]
 * Univers suivi (par défaut) ou toutes les entrées du référentiel, avec leurs déclarants SEC et la preuve de vérification.
 */
export async function investors(env: Env, req: Request): Promise<Response> {
  const all = new URL(req.url).searchParams.get("include") === "all";
  const { results } = await env.DB.prepare(
    `SELECT i.id, i.display_name, i.manager_name, i.strategy_family, i.strategy_description, i.tracking_status,
            i.in_universe, i.universe_note, i.data_status, i.provenance,
            f.cik, f.legal_name, f.role, f.verification_status, f.verification_source_url, f.verified_at, f.notes AS filer_notes
     FROM investors i LEFT JOIN investor_filers f ON f.investor_id = i.id
     ${all ? "" : "WHERE i.in_universe = 1"}
     ORDER BY i.strategy_family, i.display_name, f.role DESC`,
  ).all<Row>();

  const map = new Map<string, Record<string, unknown> & { sec_filers: unknown[] }>();
  for (const r of results) {
    if (!map.has(r.id)) {
      map.set(r.id, {
        id: r.id, display_name: r.display_name, manager_name: r.manager_name, strategy_family: r.strategy_family,
        strategy_description: r.strategy_description, tracking_status: r.tracking_status, in_universe: r.in_universe === 1,
        universe_note: r.universe_note, data_status: r.data_status, provenance: r.provenance, sec_filers: [],
      });
    }
    if (r.cik) {
      map.get(r.id)!.sec_filers.push({
        cik: r.cik, legal_name: r.legal_name, role: r.role, verification_status: r.verification_status,
        verification_source_url: r.verification_source_url, verified_at: r.verified_at, notes: r.filer_notes,
      });
    }
  }
  const list = [...map.values()];
  return json({
    generated_at: new Date().toISOString(),
    scope: all ? "all" : "universe",
    count: list.length,
    investors: list,
    notice: "Un CIK identifie l'entité qui dépose le 13F, pas nécessairement la marque connue. Les positions 13F couvrent le seul périmètre déclarable.",
  });
}
