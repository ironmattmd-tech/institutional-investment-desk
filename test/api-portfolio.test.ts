import { beforeAll, describe, expect, it } from "vitest";
import { call, testEnv } from "./helpers";

// Données SYNTHÉTIQUES (accessions et CUSIP fictifs) insérées dans la D1 de test.
const filing = (acc: string, inv: string, period: string, date: string, form = "13F-HR", amend: string | null = null) =>
  testEnv.DB.prepare(`INSERT INTO filings (id, investor_id, cik, accession_number, form_type, filing_date, report_period, is_amendment, amendment_type, value_unit, source_id, source_url, retrieved_at, parse_status)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(acc, inv, "0000000001", acc, form, date, period, form.endsWith("/A") ? 1 : 0, amend, "USD", "sec_edgar_13f", `test://${acc}`, "2026-12-07T00:00:00Z", "parsed");
const holding = (acc: string, i: number, cusip: string, value: number, shares: number, putCall: string | null = null) =>
  testEnv.DB.prepare(`INSERT INTO holdings (id, filing_id, cusip, issuer_name, class_title, value_reported, value_unit, shares_or_principal, share_type, put_call, source_row_hash)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`).bind(`${acc}:${i}`, acc, cusip, `ISSUER ${cusip}`, "COM", value, "USD", shares, "SH", putCall, `${acc}-${i}`);

beforeAll(async () => {
  await testEnv.DB.batch([
    filing("T-A1", "berkshire-hathaway", "2026-06-30", "2026-08-14"),
    holding("T-A1", 0, "TESTAAAA1", 600, 60), holding("T-A1", 1, "TESTBBBB2", 400, 40),
    filing("T-A2", "berkshire-hathaway", "2026-09-30", "2026-11-14"),
    holding("T-A2", 0, "TESTAAAA1", 900, 60), holding("T-A2", 1, "TESTCCCC3", 100, 10), holding("T-A2", 2, "TESTAAAA1", 500, 5, "PUT"),
    filing("T-A3", "berkshire-hathaway", "2026-09-30", "2026-11-20", "13F-HR/A", "NEW HOLDINGS"),
    holding("T-A3", 0, "TESTDDDD4", 1000, 10),
    filing("T-B1", "baupost", "2026-09-30", "2026-11-13"),
    holding("T-B1", 0, "TESTAAAA1", 50, 5), holding("T-B1", 1, "TESTCCCC3", 950, 95),
  ]);
});

describe("GET /api/v1/investors/:id/portfolio", () => {
  it("dernière période, amendement NEW HOLDINGS ajouté, poids hors options, variations", async () => {
    const res = await call("/api/v1/investors/berkshire-hathaway/portfolio");
    expect(res.status).toBe(200);
    const b = await res.json<any>();
    expect(b.periods).toEqual(["2026-09-30", "2026-06-30"]);
    expect(b.period).toBe("2026-09-30");
    expect(b.previous_period).toBe("2026-06-30");
    expect(b.filings.map((f: any) => f.accession_number).sort()).toEqual(["T-A2", "T-A3"]);
    expect(b.totals).toMatchObject({ positions: 3, equity_value_usd: 2000, options_notional_usd: 500 });
    const a = b.positions.find((p: any) => p.cusip === "TESTAAAA1" && !p.put_call);
    expect(a).toMatchObject({ weight: 0.45, change: "inchangée", shares: 60 }); // valeur en hausse, mêmes actions
    expect(b.positions.find((p: any) => p.cusip === "TESTDDDD4")).toMatchObject({ rank: 1, change: "nouvelle", weight: 0.5 });
    expect(b.positions.find((p: any) => p.put_call === "PUT")).toMatchObject({ rank: null, weight: null });
    expect(b.absent_from_filing.map((x: any) => x.cusip)).toEqual(["TESTBBBB2"]);
  });
  it("période demandée explicitement, puis période inconnue", async () => {
    const b = await (await call("/api/v1/investors/berkshire-hathaway/portfolio?period=2026-06-30")).json<any>();
    expect(b.previous_period).toBeNull();
    expect(b.positions.every((p: any) => p.change === null)).toBe(true);
    expect((await call("/api/v1/investors/berkshire-hathaway/portfolio?period=2020-03-31")).status).toBe(404);
  });
  it("investisseur inconnu → 404 ; sans dépôt → liste vide explicite", async () => {
    expect((await call("/api/v1/investors/inconnu/portfolio")).status).toBe(404);
    const b = await (await call("/api/v1/investors/fundsmith/portfolio")).json<any>();
    expect(b.positions).toEqual([]);
    expect(b.notice).toMatch(/Aucun dépôt/);
  });
});

describe("GET /api/v1/smart-money", () => {
  it("compte les investisseurs uniques par CUSIP, sans les options", async () => {
    const b = await (await call("/api/v1/smart-money?period=2026-09-30&min=2&min_weight=0")).json<any>();
    expect(b.period).toBe("2026-09-30");
    expect(b.rows.map((r: any) => r.issuer_cusip6).sort()).toEqual(["TESTAA", "TESTCC"]);
    const a = b.rows.find((r: any) => r.issuer_cusip6 === "TESTAA");
    expect(a.holder_count).toBe(2);
    expect(a.holders.map((h: any) => h.investor_id)).toEqual(["berkshire-hathaway", "baupost"]);
  });
  it("poids minimal : une position symbolique ne compte pas comme convergence", async () => {
    // Poids : TESTAA = Berkshire 45 %, Baupost 5 % ; TESTCC = Berkshire 5 %, Baupost 95 %.
    // Seuil 10 % : chaque émetteur n'a plus qu'un gérant au-dessus du seuil → aucune convergence à 2.
    const b = await (await call("/api/v1/smart-money?period=2026-09-30&min=2&min_weight=0.1")).json<any>();
    expect(b.rows).toEqual([]);
    const b4 = await (await call("/api/v1/smart-money?period=2026-09-30&min=2&min_weight=0.04")).json<any>();
    expect(b4.rows.map((r: any) => r.issuer_cusip6).sort()).toEqual(["TESTAA", "TESTCC"]);
    const b1 = await (await call("/api/v1/smart-money?period=2026-09-30&min=1&min_weight=0.1")).json<any>();
    expect(b1.rows.find((r: any) => r.issuer_cusip6 === "TESTAA").below_threshold[0]).toMatchObject({ investor_id: "baupost" });
  });
  it("min=1 inclut les positions détenues par un seul investisseur", async () => {
    const b = await (await call("/api/v1/smart-money?period=2026-09-30&min=1&min_weight=0")).json<any>();
    expect(b.count).toBe(3);
  });
});
