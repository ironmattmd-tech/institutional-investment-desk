import { describe, expect, it } from "vitest";
import { aggregate, diff, previousQuarterEnd, resolveActiveFilings, usd, type HoldingRec } from "../src/portfolio";

const F = (acc: string, form: string, date: string, amend: string | null = null, status = "parsed") =>
  ({ accession_number: acc, form_type: form, filing_date: date, report_period: "2026-09-30", amendment_type: amend, parse_status: status });

describe("résolution des amendements", () => {
  it("13F-HR seul", () => expect(resolveActiveFilings([F("a", "13F-HR", "2026-11-14")]).active).toEqual(["a"]));
  it("RESTATEMENT remplace, NEW HOLDINGS s'ajoute, dans l'ordre des dépôts", () => {
    const r = resolveActiveFilings([F("c", "13F-HR/A", "2026-12-01", "NEW HOLDINGS"), F("a", "13F-HR", "2026-11-14"), F("b", "13F-HR/A", "2026-11-20", "RESTATEMENT")]);
    expect(r.active).toEqual(["b", "c"]);
  });
  it("NEW HOLDINGS après l'original : les deux comptent", () => {
    expect(resolveActiveFilings([F("a", "13F-HR", "2026-11-14"), F("b", "13F-HR/A", "2026-11-20", "NEW HOLDINGS")]).active).toEqual(["a", "b"]);
  });
  it("amendement de type inconnu et dépôt en erreur : ignorés avec avertissement", () => {
    const r = resolveActiveFilings([F("a", "13F-HR", "2026-11-14"), F("b", "13F-HR/A", "2026-11-20"), F("c", "13F-HR/A", "2026-11-21", "RESTATEMENT", "error")]);
    expect(r.active).toEqual(["a"]);
    expect(r.warnings).toHaveLength(2);
  });
});

const H = (cusip: string, value: number | null, shares: number | null, extra: Partial<HoldingRec> = {}): HoldingRec =>
  ({ filing_id: "a", cusip, issuer_name: cusip, class_title: "COM", value_reported: value, value_unit: "USD", shares_or_principal: shares, share_type: "SH", put_call: null, ...extra });

describe("agrégation et poids", () => {
  it("convertit les milliers, somme les lignes d'un même titre, exclut les options du poids", () => {
    expect(usd({ value_reported: 5, value_unit: "USD_THOUSANDS" })).toBe(5000);
    const a = aggregate([H("X", 600, 6), H("X", 200, 2), H("Y", 200, 1), H("X", 999, 1, { put_call: "PUT" })]);
    const x = a.positions.find((p) => p.key === "X|SH|")!;
    expect(x).toMatchObject({ value_usd: 800, shares: 8, weight: 0.8 });
    expect(a.equity_total_usd).toBe(1000);
    expect(a.options_notional_usd).toBe(999);
    expect(a.positions.find((p) => p.put_call === "PUT")!.weight).toBeNull();
  });
  it("valeur manquante : position marquée incomplète, jamais comptée à zéro silencieusement", () => {
    const a = aggregate([H("X", null, 1)]);
    expect(a.positions[0].incomplete).toBe(true);
  });
});

describe("variations trimestrielles", () => {
  it("compare les quantités ; une ligne absente n'est pas qualifiée de vente", () => {
    const prev = aggregate([H("A", 100, 10), H("B", 100, 10), H("C", 100, 10)]).positions;
    const cur = aggregate([H("A", 300, 10), H("B", 100, 15), H("D", 50, 5)]).positions;
    const d = diff(cur, prev);
    expect(d.get("A|SH|")!.change).toBe("inchangée"); // valeur ×3 mais mêmes actions
    expect(d.get("B|SH|")).toMatchObject({ change: "renforcée", shares_delta: 5, shares_delta_pct: 0.5 });
    expect(d.get("D|SH|")!.change).toBe("nouvelle");
    expect(d.get("C|SH|")!.change).toBe("absente du dépôt");
  });
  it("sans période précédente : aucun libellé de variation", () => {
    expect(diff(aggregate([H("A", 1, 1)]).positions, null).get("A|SH|")!.change).toBeNull();
  });
  it("trimestre précédent", () => {
    expect(previousQuarterEnd("2026-09-30")).toBe("2026-06-30");
    expect(previousQuarterEnd("2026-03-31")).toBe("2025-12-31");
    expect(previousQuarterEnd("2026-06-30")).toBe("2026-03-31");
  });
});

describe("unité déclarée erronée (milliers après 2023)", () => {
  const H = (f: string, v: number, sh: number): HoldingRec => ({ filing_id: f, cusip: "C" + v, issuer_name: "X", class_title: "COM", value_reported: v, value_unit: "USD", shares_or_principal: sh, share_type: "SH", put_call: null });
  it("prix implicite médian < 1 $ : valeurs multipliées par 1000", () => {
    const r = aggregate([H("k", 932781, 3743854), H("k", 100, 1000), H("k", 50, 400)]);
    expect(r.equity_total_usd).toBe(932931000);
  });
  it("dépôt en dollars inchangé", () => {
    const r = aggregate([H("d", 932781000, 3743854), H("d", 100000, 1000), H("d", 50000, 400)]);
    expect(r.equity_total_usd).toBe(932931000);
  });
});
