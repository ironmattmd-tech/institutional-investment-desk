/**
 * Classification des actualités dans le Worker (déclencheur planifié), via la liaison Workers AI.
 * Petits lots, plus récentes d'abord ; un lot en échec reste « non classé » et sera repris au passage suivant.
 * Chaque passage est journalisé dans sync_runs (source workers_ai).
 */
import type { Env } from "./env";
import { SYSTEM_PROMPT, userPrompt, parseClassifications, MODEL, CLASSIFIER, type NewsItem } from "./sentiment";

export async function classifyPending(env: Env, batches = 4, size = 8): Promise<{ seen: number; classified: number; error: string | null }> {
  const started = new Date().toISOString();
  const { results } = await env.DB.prepare(`SELECT n.id, n.ticker, COALESCE(c.name, n.ticker) AS company, n.headline, n.summary FROM news n LEFT JOIN companies c ON c.ticker = n.ticker
    WHERE n.classified_at IS NULL ORDER BY n.published_at DESC LIMIT ?`).bind(batches * size).all<NewsItem>();
  if (!results.length) return { seen: 0, classified: 0, error: null };
  let classified = 0, error: string | null = null;
  for (let i = 0; i < results.length; i += size) {
    const items = results.slice(i, i + size);
    try {
      const out = (await env.AI.run(MODEL as any, { messages: [{ role: "system", content: SYSTEM_PROMPT }, { role: "user", content: userPrompt(items) }], max_tokens: 900, temperature: 0 } as any)) as { response?: unknown };
      const text = typeof out?.response === "string" ? out.response : JSON.stringify(out?.response ?? "");
      const cls = parseClassifications(text, items);
      if (!cls.length) { error ??= `réponse illisible : ${text.slice(0, 200)}`; continue; }
      const now = new Date().toISOString();
      await env.DB.batch(cls.map((c) => env.DB.prepare("UPDATE news SET direction = ?, impact = ?, topic = ?, rationale = ?, classifier = ?, classified_at = ? WHERE id = ?")
        .bind(c.direction, c.impact, c.topic, c.rationale, CLASSIFIER, now, c.id)));
      if (!classified) await env.DB.prepare("UPDATE sources SET status = 'connected' WHERE id = 'workers_ai' AND status = 'not_connected'").run();
      classified += cls.length;
    } catch (e) {
      error = (e as Error).message.slice(0, 500);
      break; // quota journalier atteint ou service indisponible : on reprendra plus tard
    }
  }
  await env.DB.prepare("INSERT INTO sync_runs (id, source_id, job_name, started_at, finished_at, status, records_seen, records_updated, error_message) VALUES (?, 'workers_ai', 'classify-news', ?, ?, ?, ?, ?, ?)")
    .bind(`classify-news-${started}`, started, new Date().toISOString(), error ? (classified ? "partial" : "error") : "success", results.length, classified, error).run();
  return { seen: results.length, classified, error };
}
