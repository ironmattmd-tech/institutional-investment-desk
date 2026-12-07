import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";
import type { TestEnv } from "./helpers";

const e = env as unknown as TestEnv;
await applyD1Migrations(e.DB, e.TEST_MIGRATIONS);
