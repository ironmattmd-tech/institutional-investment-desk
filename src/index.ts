import type { Env } from "./env";
import { error } from "./http";
import { health } from "./routes/health";
import { dataStatus } from "./routes/dataStatus";
import { investors } from "./routes/investors";

type Handler = (env: Env, req: Request) => Promise<Response>;

const ROUTES: Record<string, Handler> = {
  "/api/v1/health": (env) => health(env),
  "/api/v1/data-status": (env) => dataStatus(env),
  "/api/v1/investors": (env, req) => investors(env, req),
};

export async function handleApi(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const handler = ROUTES[path];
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
    const { pathname } = new URL(req.url);
    if (pathname.startsWith("/api/")) return handleApi(req, env);
    return env.ASSETS.fetch(req);
  },
} satisfies ExportedHandler<Env>;
