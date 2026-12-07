// Garantit l'existence de la base D1 « iid » et injecte son identifiant dans wrangler.jsonc
// (copie de travail CI uniquement : le fichier versionné garde le placeholder).
// Idempotent : si la base existe, on la réutilise ; sinon on la crée.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const NAME = "iid";
const PLACEHOLDER = "00000000-0000-0000-0000-000000000000";
const wrangler = (...args) => execFileSync("npx", ["wrangler", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });

const find = () => JSON.parse(wrangler("d1", "list", "--json")).find((d) => d.name === NAME);
let db = find();
if (!db) {
  console.log(`Base D1 « ${NAME} » absente : création.`);
  wrangler("d1", "create", NAME);
  db = find();
}
if (!db?.uuid) throw new Error("Identifiant de la base D1 introuvable après création.");

const cfg = readFileSync("wrangler.jsonc", "utf8");
if (!cfg.includes(PLACEHOLDER) && !cfg.includes(db.uuid)) throw new Error("wrangler.jsonc : placeholder database_id introuvable.");
writeFileSync("wrangler.jsonc", cfg.replaceAll(PLACEHOLDER, db.uuid));
console.log(`Base D1 « ${NAME} » : ${db.uuid}`);
