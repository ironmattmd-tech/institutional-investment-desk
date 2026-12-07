import type { D1Migration } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import type { Env } from "../src/env";

export type TestEnv = Env & { TEST_MIGRATIONS: D1Migration[] };
export const testEnv = env as unknown as TestEnv;

/** Requête de bout en bout via le handler fetch du Worker (routage assets + API). */
export function call(path: string, init?: RequestInit): Promise<Response> {
  return (exports as unknown as { default: Fetcher }).default.fetch(new Request(`https://desk.test${path}`, init));
}
