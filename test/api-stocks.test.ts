import { beforeAll, describe, expect, it } from "vitest";
import worker from "../src/index";
import { call, testEnv } from "./helpers";
import { makeSession, COOKIE } from "../src/auth";

const metrics = { years: 7, roic: 0.25, revenue_cagr_5y: 0.1, ttm: { net_income: 10 } };
const conv = { period: "2026-09-30", holders_n: 2, holders_all: 3, top10_n: 2, avg_weight: 0.05, max_weight: 0.08, new_n: 1, added_n: 0, reduced_n: 0, exited_n: 0, total_value_usd: 1e9 };

beforeAll(async () => {
  const now = "2026-12-01T00:00:00Z";
  await testEnv.DB.batch([
    testEnv.DB.prepare(`INSERT INTO companies (cik, ticker, name, sic, sic_description, is_financial, reporting_currency, taxonomy, fundamentals_json, metrics_json, conviction_json, conviction_summary_json, status, updated_at)
      VALUES ('0000000001', 'TST', 'Test Corp', '3571', 'Electronic Computers', 0, 'USD', 'us-gaap', '{"annual":[]}', ?, '{"holders":[]}', ?, 'ok', ?)`).bind(JSON.stringify(metrics), JSON.stringify(conv), now),
    testEnv.DB.prepare(`INSERT INTO companies (cik, ticker, name, is_financial, status, updated_at) VALUES ('0000000002', 'OLD', 'Old Corp', 0, 'ok', ?)`).bind(now),
    testEnv.DB.prepare(`INSERT INTO securities (cusip, issuer_cusip6, issuer_name, ticker, cik, map_status, mapped_at) VALUES ('TSTAAA101', 'TSTAAA', 'TEST CORP', 'TST', '0000000001', 'mapped', ?)`).bind(now),
    testEnv.DB.prepare(`INSERT INTO sec_events (accession_number, cik, form, filing_date, items, url) VALUES ('0000000001-26-000001', '0000000001', '8-K', date('now', '-2 days'), '2.02,9.01', 'https://www.sec.gov/x')`),
    testEnv.DB.prepare(`INSERT INTO quotes (ticker, price, prev_close, change_pct, market_cap_usd, retrieved_at, source_id) VALUES ('TST', 100, 98, 2.04, 5e9, ?, 'finnhub')`).bind(now),
    testEnv.DB.prepare(`INSERT INTO news (id, ticker, published_at, headline, publisher, url, retrieved_at, source_id) VALUES ('finnhub:1', 'TST', datetime('now', '-1 day'), 'Titre', 'Reuters', 'https://example.com/a', ?, 'finnhub')`).bind(now),
  ]);
});

describe("API actions (site public : données Finnhub non servies)", () => {
  it("screener : univers suivi seulement, blocs JSON intacts, pas de cours", async () => {
    const b = await (await call("/api/v1/stocks")).json<any>();
    expect(b.count).toBe(1);
    expect(b.market_data).toBe(false);
    expect(b.market_notice).toMatch(/DESK_PASSWORD/);
    expect(b.rows[0]).toMatchObject({ ticker: "TST", metrics, conviction: conv, quote: null });
  });
  it("fiche : classes, événements SEC ; actualités masquées", async () => {
    const b = await (await call("/api/v1/stocks/tst")).json<any>();
    expect(b.ticker).toBe("TST");
    expect(b.classes[0].cusip).toBe("TSTAAA101");
    expect(b.sec_events[0].items).toBe("2.02,9.01");
    expect(b.news).toBeNull();
    expect(b.quote).toBeNull();
  });
  it("fiche : ticker inconnu ou invalide", async () => {
    expect((await call("/api/v1/stocks/ZZZZ")).status).toBe(404);
    expect((await call("/api/v1/stocks/%27--")).status).toBe(400);
  });
  it("comparatif et fil", async () => {
    const c = await (await call("/api/v1/compare?tickers=TST,NOPE")).json<any>();
    expect(c.rows.map((r: any) => r.ticker)).toEqual(["TST"]);
    expect(c.missing).toEqual(["NOPE"]);
    expect((await call("/api/v1/compare?tickers=A,B,C,D,E")).status).toBe(400);
    const f = await (await call("/api/v1/feed?days=7")).json<any>();
    expect(f.sec_events[0].ticker).toBe("TST");
    expect(f.news).toBeNull();
  });
});

describe("accès privé (DESK_PASSWORD)", () => {
  const env = () => ({ ...testEnv, DESK_PASSWORD: "un-mot-de-passe-de-test-long" });
  const go = (path: string, init?: RequestInit) => worker.fetch(new Request(`https://desk.test${path}`, init), env());
  it("sans session : pages redirigées vers /login, API en 401, santé accessible", async () => {
    const r = await go("/");
    expect(r.status).toBe(302);
    expect(r.headers.get("location")).toBe("/login?next=%2F");
    expect((await go("/api/v1/stocks")).status).toBe(401);
    expect((await go("/api/v1/health")).status).toBe(200);
    expect((await go("/login")).status).toBe(200);
  });
  it("mauvais mot de passe refusé, bon mot de passe → cookie signé", async () => {
    const bad = await go("/login", { method: "POST", body: new URLSearchParams({ password: "faux", next: "/" }) });
    expect(bad.status).toBe(401);
    const ok = await go("/login", { method: "POST", body: new URLSearchParams({ password: "un-mot-de-passe-de-test-long", next: "//evil.example" }) });
    expect(ok.status).toBe(303);
    expect(ok.headers.get("location")).toBe("/"); // redirection externe neutralisée
    const cookie = ok.headers.get("set-cookie")!;
    expect(cookie).toMatch(/HttpOnly; Secure; SameSite=Lax/);
    const r = await go("/api/v1/stocks", { headers: { cookie: cookie.split(";")[0] } });
    expect(r.status).toBe(200);
    const b = await r.json<any>();
    expect(b.market_data).toBe(true);
    expect(b.rows[0].quote.price).toBe(100);
    const s = await (await go("/api/v1/stocks/TST", { headers: { cookie: cookie.split(";")[0] } })).json<any>();
    expect(s.news[0].headline).toBe("Titre");
  });
  it("cookie falsifié ou expiré refusé", async () => {
    expect((await go("/api/v1/stocks", { headers: { cookie: `${COOKIE}=9999999999.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA` } })).status).toBe(401);
    const expired = await makeSession(env(), Date.now() - 31 * 86_400_000);
    expect((await go("/api/v1/stocks", { headers: { cookie: `${COOKIE}=${expired}` } })).status).toBe(401);
    const other = await makeSession({ ...env(), DESK_PASSWORD: "autre-mot-de-passe" });
    expect((await go("/api/v1/stocks", { headers: { cookie: `${COOKIE}=${other}` } })).status).toBe(401);
  });
});
