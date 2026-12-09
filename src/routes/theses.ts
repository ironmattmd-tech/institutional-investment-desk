/** GET /api/v1/theses?ticker=X | ?investor=id — thèses extraites des documents SEC des gérants. */
import type { Env } from "../env";
import { error, json } from "../http";

export async function theses(env: Env, req: Request): Promise<Response> {
  const u = new URL(req.url), ticker = u.searchParams.get("ticker")?.toUpperCase().replace(/[./]/g, "-"), investor = u.searchParams.get("investor");
  if (!ticker && !investor) return error(400, "bad_request", "Paramètre ticker ou investor requis.");
  const where = ticker ? "t.ticker = ?" : "t.investor_id = ?";
  const { results } = await env.DB.prepare(`SELECT t.ticker, t.company, t.stance, t.summary, t.quote, t.filed_at, t.investor_id, i.display_name AS investor,
      d.kind, d.form_type, d.title, d.url, d.event_date
    FROM theses t JOIN manager_docs d ON d.id = t.doc_id JOIN investors i ON i.id = t.investor_id
    WHERE ${where} ORDER BY t.filed_at DESC LIMIT 120`).bind(ticker ?? investor).all();
  const [cov] = (await env.DB.prepare(`SELECT COUNT(*) AS docs, SUM(extracted_at IS NOT NULL) AS done FROM manager_docs`).all<any>()).results;
  const { results: status } = await env.DB.prepare(`SELECT kind, COALESCE(extract_error, CASE WHEN extracted_at IS NULL THEN 'en attente' ELSE 'ok' END) AS state, COUNT(*) AS n FROM manager_docs GROUP BY 1, 2 ORDER BY 1, 3 DESC`).all();
  return json({ rows: results, coverage: { ...cov, status }, method: "Documents SEC des gérants (Item 4 des Schedule 13D, discussion du gérant des rapports N-CSR). Résumé en français par un modèle de langage (Llama 3.3 70B) : interprétation automatique, à vérifier dans le document. La citation n'est affichée que si elle figure mot pour mot dans le texte." });
}
