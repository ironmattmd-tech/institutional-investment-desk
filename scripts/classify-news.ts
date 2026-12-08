/**
 * Bilan de la classification des actualités (faite par le Worker, src/classify.ts) : couverture, répartition, derniers passages.
 * Usage : CLOUDFLARE_API_TOKEN=… npx tsx scripts/classify-news.ts
 */
import { d1, log } from "./lib.ts";

const [tot] = d1(`SELECT COUNT(*) n, SUM(classified_at IS NOT NULL) c, SUM(summary IS NOT NULL) s FROM news`);
const dist = d1(`SELECT direction, impact, COUNT(*) n FROM news WHERE classified_at IS NOT NULL GROUP BY 1, 2 ORDER BY n DESC`);
const runs = d1(`SELECT started_at, status, records_seen, records_updated, error_message FROM sync_runs WHERE source_id = 'workers_ai' ORDER BY started_at DESC LIMIT 6`);
const sample = d1(`SELECT ticker, direction, impact, topic, rationale, substr(headline, 1, 110) h FROM news WHERE impact = 'importante' ORDER BY published_at DESC LIMIT 12`);
log(`## Classification des actualités\n\n- actualités : ${tot.n} · classées : ${tot.c ?? 0} · avec résumé : ${tot.s ?? 0}`);
log(`- répartition : ${dist.map((r: any) => `${r.direction}/${r.impact} ${r.n}`).join(", ") || "aucune"}`);
log(`- derniers passages :\n${runs.map((r: any) => `  - ${r.started_at} ${r.status} ${r.records_updated}/${r.records_seen}${r.error_message ? ` — ${r.error_message}` : ""}`).join("\n") || "  aucun"}`);
log(`- exemples « importante » :\n${sample.map((r: any) => `  - ${r.ticker} ${r.direction} [${r.topic}] ${r.h} — ${r.rationale}`).join("\n")}`);
