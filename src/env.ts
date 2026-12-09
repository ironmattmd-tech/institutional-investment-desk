export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  /** Liaison Workers AI : classification des actualités (src/classify.ts). */
  AI: Ai;
  APP_VERSION: string;
  THESES_ENABLED?: string;
  ENVIRONMENT: string;
  /** Secret Worker : active l'accès privé (et les données sous licence personnelle). */
  DESK_PASSWORD?: string;
}
