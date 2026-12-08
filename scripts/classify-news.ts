/**
 * Classe les actualités non classées (plus récentes d'abord) avec Cloudflare Workers AI.
 * Budget : --max=N actualités par passage (défaut 400), 8 par appel. Un appel en échec laisse les actualités « non classées ».
 * Usage : CLOUDFLARE_API_TOKEN=… CLOUDFLARE_ACCOUNT_ID=… npx tsx scripts/classify-news.ts [--max=400] [--dry-run]
 */
import { d1, d1File, q, log, sleep, chunks } from "./lib.ts";
import { SYSTEM_PROMPT, userPrompt, parseClassifications, MODEL, CLASSIFIER, type NewsItem, type Classification } from "../src/sentiment.ts";

const MAX = Number(process.argv.find((a: string) => a.startsWith("--max="))?.split("=")[1] ?? 400);
const DRY = process.argv.includes("--dry-run");
const account = process.env.CLOUDFLARE_ACCOUNT_ID, token = process.env.CLOUDFLARE_API_TOKEN;
if (!account || !token) throw new Error("CLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_API_TOKEN manquants");

const rows = d1(`SELECT n.id, n.ticker, COALESCE(c.name, n.ticker) AS company, n.headline, n.summary FROM news n LEFT JOIN companies c ON c.ticker = n.ticker
  WHERE n.classified_at IS NULL ORDER BY n.published_at DESC LIMIT ${Math.max(1, Math.min(2000, MAX))}`) as NewsItem[];
log(`## Classification des actualités\n\n${rows.length} actualités à classer (modèle ${MODEL})`);

async function run(items: NewsItem[]): Promise<{ out: Classification[]; err?: string }> {
  for (let attempt = 1; attempt <= 3; attempt++) {
    let r: Response;
    try {
      r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${MODEL}`, {
        method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ messages: [{ role: "system", content: SYSTEM_PROMPT }, { role: "user", content: userPrompt(items) }], max_tokens: 900, temperature: 0 }),
      });
    } catch (e) { await sleep(3000 * attempt); continue; }
    if (r.status === 429 || r.status >= 500) { await sleep(5000 * attempt); continue; }
    const j: any = await r.json().catch(() => null);
    if (!r.ok || !j?.success) return { out: [], err: `HTTP ${r.status} ${JSON.stringify(j?.errors ?? j).slice(0, 300)}` };
    const res = j.result?.response;
    const text = typeof res === "string" ? res : JSON.stringify(res);
    return { out: parseClassifications(text, items) };
  }
  return { out: [], err: "échec après 3 tentatives" };
}

const now = new Date().toISOString();
const sql: string[] = [];
let ok = 0, failedCalls = 0;
const errs: string[] = [];
const dist: Record<string, number> = {};
for (const batch of chunks(rows, 8)) {
  const { out, err } = await run(batch);
  if (err) { failedCalls++; errs.push(err); if (failedCalls >= 3 && ok === 0) break; continue; }
  for (const c of out) {
    ok++; dist[`${c.direction}/${c.impact}`] = (dist[`${c.direction}/${c.impact}`] ?? 0) + 1;
    sql.push(`UPDATE news SET direction = ${q(c.direction)}, impact = ${q(c.impact)}, topic = ${q(c.topic)}, rationale = ${q(c.rationale)}, classifier = ${q(CLASSIFIER)}, classified_at = ${q(now)} WHERE id = ${q(c.id)};`);
  }
}
log(`- classées : ${ok}/${rows.length} · appels en échec : ${failedCalls}${errs.length ? `\n- première erreur : ${errs[0]}` : ""}`);
log(`- répartition : ${Object.entries(dist).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(", ")}`);
if (!DRY && sql.length) d1File("/tmp/classify.sql", sql);
if (failedCalls && ok === 0 && rows.length) process.exit(1);
