import { describe, expect, it } from "vitest";
import { testEnv } from "./helpers";

const db = () => testEnv.DB;

describe("référentiel (migration 0002)", () => {
  it("30 investisseurs, 6 par famille, statut needs_review, données manual", async () => {
    const { results } = await db().prepare("SELECT strategy_family, COUNT(*) n FROM investors GROUP BY strategy_family").all<any>();
    expect(results).toHaveLength(5);
    for (const r of results) expect(r.n).toBe(6);
    const bad = await db().prepare("SELECT COUNT(*) n FROM investors WHERE tracking_status<>'needs_review' OR data_status<>'manual'").first<any>();
    expect(bad.n).toBe(0);
  });
  it("aucun CIK n'est pré-rempli", async () => {
    expect((await db().prepare("SELECT COUNT(*) n FROM investor_filers").first<any>()).n).toBe(0);
  });
});

describe("contraintes", () => {
  it("refuse un statut de suivi hors liste", async () => {
    await expect(
      db().prepare("UPDATE investors SET tracking_status='maybe' WHERE id='scion'").run(),
    ).rejects.toThrow(/CHECK/);
  });
  it("refuse un CIK 'verified' sans preuve ni date", async () => {
    await expect(
      db().prepare("INSERT INTO investor_filers (cik, investor_id, legal_name, verification_status) VALUES ('0000000001','scion','X','verified')").run(),
    ).rejects.toThrow(/CHECK/);
  });
  it("refuse un CIK mal formé", async () => {
    await expect(
      db().prepare("INSERT INTO investor_filers (cik, investor_id, legal_name) VALUES ('12345','scion','X')").run(),
    ).rejects.toThrow(/CHECK/);
  });
  it("déduplique un dépôt (accession unique) et une ligne de position (hash unique)", async () => {
    const f = "INSERT INTO filings (id, cik, accession_number, form_type, filing_date, report_period, source_id, source_url, retrieved_at) VALUES (?,?,?,?,?,?,?,?,?)";
    const args = ["0000000001", "TEST-ACC-1", "13F-HR", "2026-11-14", "2026-09-30", "sec_edgar_13f", "test://fixture", "2026-12-07T00:00:00Z"];
    await db().prepare(f).bind("f1", ...args).run();
    await expect(db().prepare(f).bind("f2", ...args).run()).rejects.toThrow(/UNIQUE/);
    const h = "INSERT INTO holdings (id, filing_id, cusip, issuer_name, value_unit, source_row_hash) VALUES (?,?,?,?,?,?)";
    await db().prepare(h).bind("h1", "f1", "TESTCUSIP", "TEST ISSUER", "USD", "hash-a").run();
    await expect(db().prepare(h).bind("h2", "f1", "TESTCUSIP", "TEST ISSUER", "USD", "hash-a").run()).rejects.toThrow(/UNIQUE/);
  });
  it("refuse une unité de valeur inconnue", async () => {
    await expect(
      db().prepare("INSERT INTO holdings (id, filing_id, cusip, issuer_name, value_unit, source_row_hash) VALUES ('h9','f1','C','I','EUR','z')").run(),
    ).rejects.toThrow(/CHECK/);
  });
});
