/**
 * Client HTTP SEC EDGAR, utilisable dans un Worker comme dans Node (GitHub Actions).
 * Règles SEC (https://www.sec.gov/os/accessing-edgar-data) : User-Agent déclaré « Nom e-mail »,
 * 10 requêtes/s maximum. On vise bien moins : un intervalle minimal entre deux requêtes.
 */

export interface SecClientOptions {
  userAgent: string;
  /** Intervalle minimal entre deux requêtes, en ms. 250 ms = 4 req/s max. */
  minIntervalMs?: number;
  maxAttempts?: number;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

export class SecHttpError extends Error {
  constructor(public status: number, public url: string, message: string) {
    super(message);
  }
}

const RETRYABLE = new Set([429, 500, 502, 503, 504]);

export function assertUserAgent(ua: string | undefined): string {
  const v = (ua ?? "").trim();
  // La SEC demande un nom et une adresse de contact : on exige au moins un e-mail plausible.
  if (!/\S+\s+\S+@\S+\.\S+/.test(v)) {
    throw new Error("SEC_USER_AGENT manquant ou invalide : format attendu « Nom e-mail@domaine.tld ».");
  }
  return v;
}

export function createSecClient(opts: SecClientOptions) {
  const userAgent = assertUserAgent(opts.userAgent);
  const minInterval = opts.minIntervalMs ?? 250;
  const maxAttempts = opts.maxAttempts ?? 4;
  const doFetch = opts.fetchImpl ?? fetch;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let last = 0;

  async function throttled(url: string): Promise<Response> {
    const wait = last + minInterval - Date.now();
    if (wait > 0) await sleep(wait);
    last = Date.now();
    return doFetch(url, { headers: { "User-Agent": userAgent, "Accept-Encoding": "gzip, deflate" } });
  }

  async function get(url: string): Promise<Response> {
    let attempt = 0;
    for (;;) {
      attempt++;
      const res = await throttled(url);
      if (res.ok) return res;
      if (!RETRYABLE.has(res.status) || attempt >= maxAttempts) {
        throw new SecHttpError(res.status, url, `SEC ${res.status} sur ${url} après ${attempt} tentative(s)`);
      }
      const retryAfter = Number(res.headers.get("retry-after"));
      const backoff = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1000 * 2 ** (attempt - 1);
      await sleep(backoff);
    }
  }

  return {
    userAgent,
    async getJson<T = unknown>(url: string): Promise<T> {
      return (await get(url)).json() as Promise<T>;
    },
    async getText(url: string): Promise<string> {
      return (await get(url)).text();
    },
  };
}

export type SecClient = ReturnType<typeof createSecClient>;
