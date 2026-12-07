import type { Env } from "../env";
import { json } from "../http";
import { isProtected } from "../auth";

/** Une source connectée sans succès depuis plus longtemps que ce délai est signalée 'stale'. */
export const STALE_AFTER_HOURS = 48;

type QualityStatus = "valid" | "warning" | "stale" | "missing" | "error";

interface SourceRow {
  id: string;
  source_name: string;
  source_type: string;
  status: string;
  publication_lag: string | null;
  base_url: string | null;
  terms_url: string | null;
  notes: string | null;
  last_attempt_at: string | null;
  last_attempt_status: string | null;
  last_error: string | null;
  last_success_at: string | null;
  source_period: string | null;
}

export function qualityOf(s: SourceRow, now: Date): { quality_status: QualityStatus; reason: string } {
  if (s.status !== "connected") {
    return { quality_status: "missing", reason: "Connecteur non implémenté ou désactivé : aucune donnée collectée." };
  }
  if (s.last_attempt_status === "error" && (!s.last_success_at || (s.last_attempt_at ?? "") > s.last_success_at)) {
    return { quality_status: "error", reason: `Dernière tentative en échec : ${s.last_error ?? "erreur non détaillée"}` };
  }
  if (!s.last_success_at) {
    return { quality_status: "missing", reason: "Connecteur actif mais aucune collecte réussie." };
  }
  const ageH = (now.getTime() - Date.parse(s.last_success_at)) / 3_600_000;
  if (ageH > STALE_AFTER_HOURS) {
    return { quality_status: "stale", reason: `Dernier succès il y a ${Math.round(ageH)} h (seuil ${STALE_AFTER_HOURS} h).` };
  }
  if (s.last_attempt_status === "partial") {
    return { quality_status: "warning", reason: "Dernière collecte partielle." };
  }
  return { quality_status: "valid", reason: "Dernière collecte réussie dans le délai attendu." };
}

const SOURCES_SQL = `
SELECT s.id, s.source_name, s.source_type, s.status, s.publication_lag, s.base_url, s.terms_url, s.notes,
  (SELECT started_at    FROM sync_runs r WHERE r.source_id = s.id ORDER BY started_at DESC LIMIT 1) AS last_attempt_at,
  (SELECT status        FROM sync_runs r WHERE r.source_id = s.id ORDER BY started_at DESC LIMIT 1) AS last_attempt_status,
  (SELECT error_message FROM sync_runs r WHERE r.source_id = s.id ORDER BY started_at DESC LIMIT 1) AS last_error,
  (SELECT MAX(finished_at) FROM sync_runs r WHERE r.source_id = s.id AND r.status = 'success') AS last_success_at,
  (SELECT source_period FROM sync_runs r WHERE r.source_id = s.id AND r.status = 'success' ORDER BY finished_at DESC LIMIT 1) AS source_period
FROM sources s ORDER BY s.id`;

/**
 * GET /api/v1/data-status
 * État de chaque source (last_attempt_at, last_success_at, source_period, status) + volumétrie.
 * Une seule requête batch D1 (une sous-requête au sens des quotas Workers).
 */
export async function dataStatus(env: Env): Promise<Response> {
  const [sources, investors, filers, filings, holdings, companies, securities] = await env.DB.batch([
    env.DB.prepare(SOURCES_SQL),
    env.DB.prepare("SELECT tracking_status, COUNT(*) AS n FROM investors GROUP BY tracking_status"),
    env.DB.prepare("SELECT verification_status, COUNT(*) AS n FROM investor_filers GROUP BY verification_status"),
    env.DB.prepare("SELECT parse_status, COUNT(*) AS n, MAX(report_period) AS latest_period, MAX(filing_date) AS latest_filing_date FROM filings GROUP BY parse_status"),
    // Pas de COUNT(*) sur holdings (lecture de toute la table, coûteuse en quota) : total issu du journal de synchro.
    env.DB.prepare("SELECT COALESCE(SUM(records_updated), 0) AS n FROM sync_runs WHERE source_id = 'sec_edgar_13f' AND status IN ('success','partial')"),
    env.DB.prepare("SELECT COUNT(*) AS total, COALESCE(SUM(conviction_summary_json IS NOT NULL), 0) AS tracked, COALESCE(SUM(fundamentals_json IS NOT NULL), 0) AS with_fundamentals, COALESCE(SUM(status <> 'ok'), 0) AS incomplete FROM companies"),
    env.DB.prepare("SELECT map_status, COUNT(*) AS n FROM securities GROUP BY map_status"),
  ]);

  const now = new Date();
  const srcRows = (sources.results as unknown as SourceRow[]).map((s) => ({
    id: s.id,
    name: s.source_name,
    type: s.source_type,
    connection_status: s.status,
    ...qualityOf(s, now),
    last_attempt_at: s.last_attempt_at,
    last_attempt_status: s.last_attempt_status,
    last_success_at: s.last_success_at,
    source_period: s.source_period,
    last_error: s.last_error,
    publication_lag: s.publication_lag,
    base_url: s.base_url,
    terms_url: s.terms_url,
    notes: s.notes,
  }));

  const byKey = (rows: unknown[], key: string) =>
    Object.fromEntries((rows as Record<string, unknown>[]).map((r) => [String(r[key]), Number(r.n)]));
  const invBy = byKey(investors.results, "tracking_status");
  const filerBy = byKey(filers.results, "verification_status");
  const filingRows = filings.results as { parse_status: string; n: number; latest_period: string | null; latest_filing_date: string | null }[];

  return json({
    generated_at: now.toISOString(),
    stale_after_hours: STALE_AFTER_HOURS,
    connected_sources: srcRows.filter((s) => s.connection_status === "connected").length,
    sources: srcRows,
    investors: {
      total: Object.values(invBy).reduce((a, b) => a + b, 0),
      by_tracking_status: invBy,
    },
    sec_filers: {
      total: Object.values(filerBy).reduce((a, b) => a + b, 0),
      verified: filerBy.verified ?? 0,
      by_verification_status: filerBy,
    },
    filings: {
      total: filingRows.reduce((a, r) => a + Number(r.n), 0),
      by_parse_status: Object.fromEntries(filingRows.map((r) => [r.parse_status, Number(r.n)])),
      latest_report_period: filingRows.map((r) => r.latest_period).filter(Boolean).sort().pop() ?? null,
      latest_filing_date: filingRows.map((r) => r.latest_filing_date).filter(Boolean).sort().pop() ?? null,
    },
    holdings: { total: Number((holdings.results[0] as { n: number }).n), method: "somme des lignes écrites par les synchronisations" },
    companies: companies.results[0],
    securities: byKey(securities.results, "map_status"),
    access: { protected: isProtected(env), market_data_served: isProtected(env) },
    notice:
      "Les positions 13F couvrent le seul périmètre déclarable 13F, publié jusqu'à 45 jours après la fin du trimestre. Elles ne constituent ni un portefeuille complet ni une position actuelle.",
  });
}
