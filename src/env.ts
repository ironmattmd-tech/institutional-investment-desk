export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  APP_VERSION: string;
  ENVIRONMENT: string;
  /** Secret Worker : active l'accès privé (et les données sous licence personnelle). */
  DESK_PASSWORD?: string;
}
