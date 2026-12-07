/** Outils partagés par les robots de collecte (GitHub Actions) : accès D1 via wrangler, échappement SQL, journal. */
import { execFileSync } from "node:child_process";
import { appendFileSync, writeFileSync } from "node:fs";

export function d1(sql: string): any[] {
  const out = execFileSync("npx", ["wrangler", "d1", "execute", "iid", "--remote", "--json", "--command", sql], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], maxBuffer: 512 * 1024 * 1024 });
  return JSON.parse(out)[0].results;
}
export function d1File(path: string, statements: string[]) {
  writeFileSync(path, statements.join("\n"));
  execFileSync("npx", ["wrangler", "d1", "execute", "iid", "--remote", "--yes", "--file", path], { stdio: "inherit" });
}
export const q = (v: unknown) => v === null || v === undefined ? "NULL" : typeof v === "number" ? (Number.isFinite(v) ? String(v) : "NULL") : typeof v === "boolean" ? (v ? "1" : "0") : `'${String(v).replace(/'/g, "''")}'`;
export const log = (m: string) => { console.log(m); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, m + "\n"); };
export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
export const chunks = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
