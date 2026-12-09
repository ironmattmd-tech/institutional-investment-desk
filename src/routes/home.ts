/** GET /api/v1/home — résumé léger de l'accueil : compteurs, mouvements du trimestre, convergences, actualités à surveiller. */
import type { Env } from "../env";
import { json } from "../http";
import { isProtected } from "../auth";

export async function home(env: Env): Promise<Response> {
  const market = isProtected(env);
  const since = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 19);
  const strong = `(CAST(c.conviction_summary_json->>'$.holders_n' AS INTEGER) >= 3 OR CAST(c.conviction_summary_json->>'$.max_weight' AS REAL) >= 0.10)`;
  const stmts = [
    env.DB.prepare(`SELECT (SELECT COUNT(*) FROM investors WHERE in_universe = 1) AS investors,
        (SELECT COUNT(*) FROM companies WHERE conviction_summary_json IS NOT NULL) AS stocks,
        (SELECT COUNT(*) FROM companies WHERE CAST(conviction_summary_json->>'$.holders_n' AS INTEGER) >= 3) AS convergences,
        (SELECT conviction_json->>'$.period' FROM companies WHERE conviction_json IS NOT NULL LIMIT 1) AS period,
        (SELECT COUNT(*) FROM news WHERE published_at >= ?) AS news_7d`).bind(since),
    env.DB.prepare(`SELECT c.ticker, c.name, q.logo_url AS logo, h.value->>'$.name' AS investor, h.value->>'$.change' AS change,
        CAST(h.value->>'$.weight' AS REAL) AS weight, CAST(h.value->>'$.previous_weight' AS REAL) AS previous_weight
      FROM companies c LEFT JOIN quotes q ON q.ticker = c.ticker, json_each(c.conviction_json, '$.holders') h
      WHERE c.conviction_json IS NOT NULL AND h.value->>'$.change' IN ('nouvelle', 'renforcée') AND CAST(h.value->>'$.weight' AS REAL) >= 0.02
      ORDER BY weight DESC LIMIT 12`),
    env.DB.prepare(`SELECT c.ticker, c.name, q.logo_url AS logo, CAST(c.conviction_summary_json->>'$.holders_n' AS INTEGER) AS holders_n,
        CAST(c.conviction_summary_json->>'$.avg_weight' AS REAL) AS avg_weight, CAST(c.conviction_summary_json->>'$.max_weight' AS REAL) AS max_weight
      FROM companies c LEFT JOIN quotes q ON q.ticker = c.ticker WHERE c.conviction_summary_json IS NOT NULL
      ORDER BY holders_n DESC, avg_weight DESC LIMIT 10`),
  ];
  if (market) stmts.push(env.DB.prepare(`SELECT n.ticker, c.name, n.published_at, n.headline, n.publisher, n.url, n.direction, n.impact
      FROM news n JOIN companies c ON c.ticker = n.ticker
      WHERE n.published_at >= ? AND n.impact = 'importante' AND ${strong}
      ORDER BY n.published_at DESC LIMIT 8`).bind(since));
  const [counts, moves, conv, watch] = await env.DB.batch(stmts);
  return json({ counts: counts.results[0], moves: moves.results, convergences: conv.results, watch: market ? watch.results : null, market_data: market });
}
