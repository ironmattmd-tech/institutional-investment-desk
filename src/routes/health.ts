import type { Env } from "../env";
import { json } from "../http";

/**
 * GET /api/v1/health
 * Vérifie que le Worker répond et que D1 est joignable ET migrée (lecture de la table sources).
 * 200 si tout va bien, 503 sinon — avec le détail de l'erreur, jamais masquée.
 */
export async function health(env: Env): Promise<Response> {
  const started = Date.now();
  let db: { ok: boolean; latency_ms: number; migrated: boolean; error?: string };
  try {
    const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM sources").first<{ n: number }>();
    db = { ok: true, latency_ms: Date.now() - started, migrated: (row?.n ?? 0) > 0 };
  } catch (e) {
    db = { ok: false, latency_ms: Date.now() - started, migrated: false, error: (e as Error).message };
  }
  const ok = db.ok && db.migrated;
  return json(
    {
      status: ok ? "ok" : "degraded",
      service: "institutional-investment-desk-api",
      version: env.APP_VERSION,
      environment: env.ENVIRONMENT,
      checked_at: new Date().toISOString(),
      checks: { database: db },
    },
    ok ? 200 : 503,
  );
}
