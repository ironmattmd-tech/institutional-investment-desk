/**
 * Extraction des thèses des gérants à partir de leurs documents SEC (Worker, déclencheur planifié, Workers AI).
 * INTERPRÉTATION automatique : un modèle résume ce que le gérant dit d'une société. La citation n'est gardée
 * que si elle figure mot pour mot dans le document (contrôle anti-invention).
 */
import type { Env } from "./env";
import { MODEL } from "./sentiment";

export const THESIS_CLASSIFIER = "workers-ai:llama-3.3-70b-fp8-fast:theses-v1";
export const STANCES = ["achat", "renforcement", "allègement", "vente", "conservation", "activisme", "mention"] as const;
export type Stance = (typeof STANCES)[number];
export interface Thesis { company: string; stance: Stance; summary: string; quote: string | null }

export const SYSTEM_13D = `You read Item 4 ("Purpose of Transaction") of a Schedule 13D filed by an investment manager about ONE company.
Summarize, in French, what the manager intends or thinks about that company and why (2 sentences max, factual, no advice).
Ignore boilerplate (generic reservations of rights, "may acquire or dispose", "no plans except as described") unless it is all there is: then say so plainly.
stance: "activisme" if the manager seeks change (board seats, strategy, sale, buybacks, governance, settlement, nominations, letters to the board); "achat" if it only states an investment because the shares are undervalued/attractive; "vente" if it reports disposing; otherwise "conservation".
quote: copy ONE short sentence fragment (max 25 words) EXACTLY as written in the text, or "" if none is meaningful.
Answer ONLY with JSON: {"stance":"…","summary":"…","quote":"…"}`;

export const SYSTEM_NCSR = `You read the portfolio manager's discussion from a mutual fund shareholder report.
List every company about which the manager says something specific: a purchase, an addition, a trim, a sale, or a stated view on the business (thesis, contribution to performance with a reason).
For each: company (as named in the text), stance (achat = new position, renforcement = added, allègement = trimmed, vente = exited/sold, conservation = held with a stated view, mention = only named as contributor/detractor without reason),
summary in French (1–2 sentences: what the manager did or thinks and why, only from the text), quote = ONE fragment (max 25 words) copied EXACTLY from the text about that company, or "".
Skip indexes, sectors and countries. Answer ONLY with a JSON array: [{"company":"…","stance":"…","summary":"…","quote":"…"}] (empty array if none).`;

const clean = (s: unknown, n: number) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, n) : "");
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Garde la citation seulement si elle est présente telle quelle (à la ponctuation et la casse près). */
export function verifiedQuote(quote: string, body: string): string | null {
  const q = squash(quote); if (q.split(" ").length < 4) return null;
  return squash(body).includes(q) ? quote : null;
}

export function parseTheses(text: string, body: string, single: string | null): Thesis[] {
  const m = single ? text.match(/\{[\s\S]*\}/) : text.match(/\[[\s\S]*\]/);
  if (!m) return [];
  let v: unknown; try { v = JSON.parse(m[0]); } catch { return []; }
  const arr = (single ? [v] : Array.isArray(v) ? v : []) as Record<string, unknown>[];
  const out: Thesis[] = [];
  for (const o of arr) {
    const stance = clean(o?.stance, 20) as Stance, company = single ?? clean(o?.company, 120), summary = clean(o?.summary, 600);
    if (!company || !summary || !STANCES.includes(stance)) continue;
    out.push({ company, stance, summary, quote: verifiedQuote(clean(o?.quote, 300), body) });
  }
  return out;
}

const SUFFIX = /\b(the|inc|incorporated|corp|corporation|co|company|ltd|limited|plc|holdings?|group|sa|nv|ag|se|lp|llc|class [a-c]|cl [a-c]|ord|adr|com|new|del)\b/g;
export const normName = (s: string) => squash(s).replace(SUFFIX, " ").replace(/\s+/g, " ").trim();

export function matchTicker(company: string, cusip: string | null, list: { ticker: string; name: string; cusip6: string | null }[]): string | null {
  if (cusip) { const c6 = cusip.slice(0, 6).toUpperCase(); const hit = list.find((r) => r.cusip6 === c6); if (hit) return hit.ticker; }
  const n = normName(company); if (n.length < 3) return null;
  const exact = list.find((r) => normName(r.name) === n || r.ticker === company.toUpperCase()); if (exact) return exact.ticker;
  const pre = list.filter((r) => { const k = normName(r.name); return k.length >= 5 && n.length >= 5 && (k.startsWith(n + " ") || n.startsWith(k + " ")); });
  return pre.length === 1 ? pre[0].ticker : null;
}

const chunk = (s: string, n: number) => { const out: string[] = []; for (let i = 0; i < s.length; i += n) out.push(s.slice(i, i + n)); return out; };

export async function extractTheses(env: Env, maxDocs = 5): Promise<{ docs: number; theses: number; error: string | null }> {
  const { results: docs } = await env.DB.prepare(`SELECT id, investor_id, kind, filed_at, issuer_name, issuer_cusip, body FROM manager_docs WHERE extracted_at IS NULL AND body IS NOT NULL ORDER BY filed_at DESC LIMIT ?`).bind(maxDocs).all<any>();
  if (!docs.length) return { docs: 0, theses: 0, error: null };
  const { results: list } = await env.DB.prepare(`SELECT ticker, name, issuer_cusip6 AS cusip6 FROM companies WHERE ticker IS NOT NULL`).all<any>();
  let n = 0, error: string | null = null;
  for (const d of docs) {
    const single = d.kind === "13d" ? (d.issuer_name || "Société visée") : null;
    const found: Thesis[] = [];
    try {
      for (const part of single ? [d.body.slice(0, 9000)] : chunk(d.body, 9000).slice(0, 4)) {
        const res = (await env.AI.run(MODEL as any, { messages: [{ role: "system", content: single ? SYSTEM_13D : SYSTEM_NCSR }, { role: "user", content: (single ? `Company: ${single}\n\n` : "") + part }], max_tokens: single ? 400 : 1800, temperature: 0 } as any)) as { response?: unknown };
        const text = typeof res?.response === "string" ? res.response : JSON.stringify(res?.response ?? "");
        found.push(...parseTheses(text, d.body, single));
      }
    } catch (e) { error = (e as Error).message.slice(0, 300); await env.DB.prepare(`UPDATE manager_docs SET extract_error = ? WHERE id = ?`).bind('erreur IA : ' + error, d.id).run(); break; }
    const now = new Date().toISOString(), seen = new Set<string>();
    const stmts = found.filter((t) => { const k = normName(t.company); if (seen.has(k)) return false; seen.add(k); return true; }).map((t, i) =>
      env.DB.prepare(`INSERT OR REPLACE INTO theses (id, doc_id, investor_id, ticker, company, stance, summary, quote, filed_at, classifier, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
        .bind(`${d.id}:${i}`, d.id, d.investor_id, matchTicker(t.company, single ? d.issuer_cusip : null, list), t.company, t.stance, t.summary, t.quote, d.filed_at, THESIS_CLASSIFIER, now));
    stmts.push(env.DB.prepare(`UPDATE manager_docs SET extracted_at = ?, extract_error = ? WHERE id = ?`).bind(now, found.length ? null : "aucune thèse extraite", d.id));
    await env.DB.batch(stmts); n += found.length;
  }
  return { docs: docs.length, theses: n, error };
}
