/**
 * Accès privé au desk.
 * - DESK_PASSWORD (secret Worker) absent : site public, données sous licence personnelle (Finnhub) non servies.
 * - DESK_PASSWORD présent : tout le site exige un cookie de session signé (HMAC-SHA256, 30 jours),
 *   sauf /login et /api/v1/health.
 * Le mot de passe ne transite jamais vers le front ; seule une signature dérivée est stockée dans le cookie.
 */
import type { Env } from "./env";

export const COOKIE = "iid_session";
const TTL_S = 30 * 86_400;
const enc = new TextEncoder();

export const isProtected = (env: Env) => !!env.DESK_PASSWORD && env.DESK_PASSWORD.length > 0;

async function key(env: Env) {
  return crypto.subtle.importKey("raw", enc.encode(`iid-session:${env.DESK_PASSWORD}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
const b64u = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

export async function makeSession(env: Env, now = Date.now()): Promise<string> {
  const exp = Math.floor(now / 1000) + TTL_S;
  return `${exp}.${b64u(await crypto.subtle.sign("HMAC", await key(env), enc.encode(`v1:${exp}`)))}`;
}

export async function validSession(env: Env, req: Request, now = Date.now()): Promise<boolean> {
  const raw = (req.headers.get("cookie") ?? "").split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  const m = raw?.match(/^(\d{9,12})\.([A-Za-z0-9_-]{20,})$/);
  if (!m || Number(m[1]) * 1000 < now) return false;
  try { return await crypto.subtle.verify("HMAC", await key(env), fromB64u(m[2]), enc.encode(`v1:${m[1]}`)); } catch { return false; }
}

/** Comparaison en temps constant : on compare deux HMAC plutôt que les chaînes. */
async function passwordMatches(env: Env, given: string): Promise<boolean> {
  const k = await crypto.subtle.importKey("raw", enc.encode("iid-pw-compare"), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
  const expected = await crypto.subtle.sign("HMAC", k, enc.encode(env.DESK_PASSWORD!));
  return crypto.subtle.verify("HMAC", k, expected, enc.encode(given));
}

const safeNext = (n: string | null) => (n && n.startsWith("/") && !n.startsWith("//") && !n.startsWith("/\\") ? n : "/");

const page = (msg: string, next: string) => new Response(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sillage — accès</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:radial-gradient(60% 50% at 100% 0%,rgba(255,216,102,.12),transparent 70%),#020409;color:#F6F1E4;font:14px/1.5 system-ui,sans-serif}form{background:linear-gradient(180deg,#10162a,#06090f);clip-path:polygon(0 0,calc(100% - 16px) 0,100% 16px,100% 100%,16px 100%,0 calc(100% - 16px));padding:32px;width:320px}h1{font-size:20px;letter-spacing:.3em;margin:10px 0 4px;color:#FFE9A8}svg{width:40px;height:40px;filter:drop-shadow(0 0 8px #FFD866)}p{color:#8a96a8;margin:0 0 18px;font-size:12px}input{width:100%;box-sizing:border-box;padding:10px;border:0;border-bottom:1px solid rgba(255,216,102,.4);background:rgba(255,216,102,.04);color:#F6F1E4;margin-bottom:14px}button{width:100%;padding:11px;border:0;background:#FFD866;color:#05080F;font-weight:700;letter-spacing:.12em;cursor:pointer}.err{color:#f87171;font-size:12px;margin-bottom:10px}</style></head>
<body><form method="post" action="/login"><svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 6 L4 58 M32 6 L60 58" stroke="#FFD866" stroke-width="3.2" fill="none"/><path d="M32 18 L16 48 M32 18 L48 48" stroke="#FF8A3D" stroke-width="2.2" fill="none"/></svg><h1>SILLAGE</h1><p>Accès privé</p>${msg ? `<div class="err">${msg}</div>` : ""}
<input type="hidden" name="next" value="${next.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)}"><input type="password" name="password" autocomplete="current-password" placeholder="Mot de passe" autofocus required><button>Entrer</button></form></body></html>`,
  { status: msg ? 401 : 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-frame-options": "DENY", "referrer-policy": "no-referrer" } });

/** Renvoie une réponse si la requête est interceptée (connexion, refus), sinon null. */
export async function gate(req: Request, env: Env): Promise<Response | null> {
  if (!isProtected(env)) return null;
  const url = new URL(req.url);
  if (url.pathname === "/api/v1/health") return null;
  if (url.pathname === "/logout") return new Response(null, { status: 302, headers: { location: "/login", "set-cookie": `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0` } });
  if (url.pathname === "/login") {
    if (req.method === "POST") {
      const form = await req.formData().catch(() => null);
      const pw = String(form?.get("password") ?? "");
      const next = safeNext(String(form?.get("next") ?? "/"));
      if (pw && (await passwordMatches(env, pw))) {
        return new Response(null, { status: 303, headers: { location: next, "set-cookie": `${COOKIE}=${await makeSession(env)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${TTL_S}`, "cache-control": "no-store" } });
      }
      await new Promise((r) => setTimeout(r, 600)); // freine les essais en série
      return page("Mot de passe incorrect.", next);
    }
    return page("", safeNext(url.searchParams.get("next")));
  }
  if (await validSession(env, req)) return null;
  if (url.pathname.startsWith("/api/")) {
    return new Response(JSON.stringify({ error: { code: "unauthorized", message: "Session absente ou expirée : connecte-toi sur /login." } }), { status: 401, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
  }
  return new Response(null, { status: 302, headers: { location: `/login?next=${encodeURIComponent(url.pathname + url.search)}` } });
}
