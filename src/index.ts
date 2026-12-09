import type { Env } from "./env";
import { error } from "./http";
import { health } from "./routes/health";
import { dataStatus } from "./routes/dataStatus";
import { investors } from "./routes/investors";
import { portfolio, smartMoney } from "./routes/portfolio";
import { stocks, stock, compare, feed, signals } from "./routes/stocks";
import { gate } from "./auth";
import { classifyPending } from "./classify";
import { extractTheses } from "./theses";
import { home } from "./routes/home";
import { theses } from "./routes/theses";

type Handler = (env: Env, req: Request) => Promise<Response>;

const ROUTES: Record<string, Handler> = {
  "/api/v1/health": (env) => health(env),
  "/api/v1/home": (env) => home(env),
  "/api/v1/data-status": (env) => dataStatus(env),
  "/api/v1/investors": (env, req) => investors(env, req),
  "/api/v1/smart-money": (env, req) => smartMoney(env, req),
  "/api/v1/stocks": (env) => stocks(env),
  "/api/v1/compare": (env, req) => compare(env, req),
  "/api/v1/feed": (env, req) => feed(env, req),
  "/api/v1/signals": (env, req) => signals(env, req),
  "/api/v1/theses": (env, req) => theses(env, req),
};

export async function handleApi(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const pm = path.match(/^\/api\/v1\/investors\/([a-z0-9-]+)\/portfolio$/);
  const sm = path.match(/^\/api\/v1\/stocks\/([^/]+)$/);
  const handler: Handler | undefined = ROUTES[path] ?? (pm ? (env, r) => portfolio(env, r, pm[1]) : sm ? (env) => stock(env, sm[1]) : undefined);
  if (!handler) return error(404, "not_found", `Route inconnue : ${path}`);
  if (req.method !== "GET" && req.method !== "HEAD") {
    return error(405, "method_not_allowed", "Seule la méthode GET est acceptée sur cette route.", { allow: "GET, HEAD" });
  }
  try {
    return await handler(env, req);
  } catch (e) {
    // Journal structuré, sans secret ; l'erreur est renvoyée au client plutôt que masquée.
    console.error(JSON.stringify({ level: "error", path, message: (e as Error).message }));
    return error(500, "internal_error", (e as Error).message);
  }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const blocked = await gate(req, env);
    if (blocked) return blocked;
    const { pathname } = new URL(req.url);
    if (pathname.startsWith("/api/")) return handleApi(req, env);
    return env.ASSETS.fetch(req);
  },
  async scheduled(_ev: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(classifyPending(env).then((r) => console.log(JSON.stringify({ level: "info", job: "classify-news", ...r }))));
    // Extraction des thèses en pause (09/12, demande de Math) : le quota gratuit Workers AI est réservé au classement des news.
    if (env.THESES_ENABLED === "1") ctx.waitUntil(extractTheses(env).then((r) => console.log(JSON.stringify({ level: "info", job: "extract-theses", ...r }))));
  },
} satisfies ExportedHandler<Env>;
