import { describe, expect, it } from "vitest";
import { extractFundamentals, computeMetrics, isFinancialSic, type CompanyFacts, type XbrlFact } from "../src/sec/xbrl";
import { parseIssuerSubmissions, describeItems } from "../src/sec/events";
import { interpretFigi, tickerIndex, normTicker, finnhubSymbol } from "../src/openfigi";

// Société fictive : CA +10 %/an de 2019 à 2025, exercice calendaire.
const years = [2019, 2020, 2021, 2022, 2023, 2024, 2025];
const rev = (y: number) => Math.round(100 * 1.1 ** (y - 2019) * 100) / 100;
const fy = (y: number, val: number, filedYear = y + 1, form = "10-K"): XbrlFact => ({ start: `${y}-01-01`, end: `${y}-12-31`, val, accn: `0000000000-${filedYear}-000001`, form, filed: `${filedYear}-02-15` });
const inst = (y: number, val: number): XbrlFact => ({ end: `${y}-12-31`, val, accn: `0000000000-${y + 1}-000001`, form: "10-K", filed: `${y + 1}-02-15` });
const q = (start: string, end: string, val: number, filed: string): XbrlFact => ({ start, end, val, accn: `0000000000-${filed.slice(0, 4)}-0000${end.slice(5, 7)}`, form: "10-Q", filed });

function fixture(): CompanyFacts {
  const g = (name: string, unit: string, facts: XbrlFact[]) => ({ [name]: { units: { [unit]: facts } } });
  const revOld = years.filter((y) => y <= 2020).map((y) => fy(y, rev(y)));
  const revNew = years.filter((y) => y >= 2021).map((y) => fy(y, rev(y)));
  revNew.push(fy(2023, 134, 2025)); // retraitement de 2023 dans le 10-K suivant : doit l'emporter
  revNew.push(q("2025-01-01", "2025-03-31", 40, "2025-05-01"), q("2025-04-01", "2025-06-30", 42, "2025-08-01"), q("2025-07-01", "2025-09-30", 45, "2025-11-01"));
  revNew.push(q("2026-01-01", "2026-03-31", 45, "2026-05-01"));
  const ni = years.map((y) => fy(y, rev(y) * 0.15));
  ni.push(q("2025-01-01", "2025-03-31", 6, "2025-05-01"), q("2025-04-01", "2025-06-30", 6.3, "2025-08-01"), q("2025-07-01", "2025-09-30", 6.75, "2025-11-01"), q("2026-01-01", "2026-03-31", 7, "2026-05-01"));
  return {
    cik: 1, entityName: "Société Test",
    facts: {
      "us-gaap": {
        ...g("SalesRevenueNet", "USD", revOld),
        ...g("RevenueFromContractWithCustomerExcludingAssessedTax", "USD", revNew),
        ...g("OperatingIncomeLoss", "USD", years.map((y) => fy(y, rev(y) * 0.2))),
        ...g("NetIncomeLoss", "USD", ni),
        ...g("EarningsPerShareDiluted", "USD/shares", years.map((y) => fy(y, (rev(y) * 0.15) / (100 - (y - 2019))))),
        ...g("NetCashProvidedByUsedInOperatingActivities", "USD", years.map((y) => fy(y, rev(y) * 0.18))),
        ...g("PaymentsToAcquirePropertyPlantAndEquipment", "USD", years.map((y) => fy(y, rev(y) * 0.03))),
        ...g("WeightedAverageNumberOfDilutedSharesOutstanding", "shares", years.map((y) => fy(y, 100 - (y - 2019)))),
        ...g("StockholdersEquity", "USD", years.map((y) => inst(y, 500))),
        ...g("LongTermDebt", "USD", years.map((y) => inst(y, 100))),
        ...g("CashAndCashEquivalentsAtCarryingValue", "USD", years.map((y) => inst(y, 50))),
      },
    },
  };
}

describe("extraction XBRL", () => {
  const f = extractFundamentals(fixture())!;
  it("séries annuelles : changement de concept et retraitement", () => {
    expect(f.taxonomy).toBe("us-gaap");
    expect(f.currency).toBe("USD");
    expect(f.annual.map((r) => r.fy_end)).toEqual(years.map((y) => `${y}-12-31`));
    expect(f.annual[0].revenue).toBe(100);
    expect(f.annual[4].revenue).toBe(134); // 2023 retraité
    expect(f.concepts_used.revenue.sort()).toEqual(["RevenueFromContractWithCustomerExcludingAssessedTax", "SalesRevenueNet"]);
    expect(f.annual[6].fcf).toBeCloseTo(rev(2025) * 0.15, 6);
    expect(f.annual[6].debt).toBe(100);
  });
  it("T4 déduit = exercice − 3 trimestres, BPA non déduit", () => {
    const q4 = f.quarters.find((x) => x.end === "2025-12-31")!;
    expect(q4.derived_q4).toBe(true);
    expect(q4.revenue).toBeCloseTo(rev(2025) - 127, 6);
    expect(q4.eps_diluted).toBeNull();
  });
  it("TTM = exercice + cumul en cours − cumul de l'an passé", () => {
    expect(f.ttm!.basis).toBe("FY+YTD");
    expect(f.ttm!.as_of).toBe("2026-03-31");
    expect(f.ttm!.revenue).toBeCloseTo(rev(2025) + 45 - 40, 6);
    expect(f.ttm!.net_income).toBeCloseTo(rev(2025) * 0.15 + 7 - 6, 6);
    expect(f.ttm!.cfo).toBeNull(); // pas de cumul de flux de trésorerie publié : on ne l'invente pas
  });
  it("métriques", () => {
    const m = computeMetrics(f, false);
    expect(m.revenue_cagr_5y).toBeCloseTo((rev(2025) / rev(2020)) ** (1 / 5) - 1, 6);
    expect(m.revenue_up_years_5).toBe(5);
    expect(m.op_margin).toBeCloseTo(0.2, 6);
    expect(m.fcf_conversion_5y).toBeCloseTo(1, 6);
    // ROIC = EBIT × (1 − 21 %) / capital employé brut (500 + 100, trésorerie non déduite)
    expect(m.roic).toBeCloseTo((rev(2025) * 0.2 * 0.79) / 600, 6);
    expect(m.net_debt).toBe(50);
    expect(m.share_cagr_5y).toBeLessThan(0);
    expect(m.latest_quarter!.end).toBe("2026-03-31");
    expect(m.latest_quarter!.revenue_yoy).toBeCloseTo(45 / 40 - 1, 6);
  });
  it("société financière : pas de ROIC ni de marge opérationnelle", () => {
    const m = computeMetrics(f, true);
    expect(m.roic).toBeNull();
    expect(m.op_margin).toBeNull();
    expect(m.roe).not.toBeNull();
    expect(isFinancialSic("6022")).toBe(true);
    expect(isFinancialSic("3571")).toBe(false);
    expect(isFinancialSic("6411")).toBe(false); // courtier d'assurance
  });
  it("capitaux propres négatifs : ni ROIC ni ROE", () => {
    const g = extractFundamentals(fixture())!;
    g.annual = g.annual.map((r) => ({ ...r, equity: -50 }));
    const m = computeMetrics(g, false);
    expect(m.roic).toBeNull();
    expect(m.roic_avg_5y).toBeNull();
    expect(m.roe).toBeNull();
  });
  it("capital employé quasi nul : pas de ROIC explosif", () => {
    const g = extractFundamentals(fixture())!;
    g.annual = g.annual.map((r) => ({ ...r, equity: 2, debt: 0 }));
    const m = computeMetrics(g, false);
    expect(m.roic).toBeNull();
    expect(m.roic_avg_5y).toBeNull();
  });
  it("split 25:1 détecté dans les republications : BPA et actions ramenés à la base actuelle", () => {
    const cf = fixture();
    const usg = cf.facts["us-gaap"];
    // BPA annuels déposés avant le split ; le 10-Q de nov. 2026 republie T3 2025 et le cumul 9 mois divisés par 25.
    usg.EarningsPerShareDiluted.units["USD/shares"] = [
      ...years.map((y) => fy(y, 100 + y - 2019)),
      q("2025-07-01", "2025-09-30", 84.5, "2025-11-01"), q("2025-07-01", "2025-09-30", 3.38, "2026-11-01"),
      q("2025-01-01", "2025-09-30", 150, "2025-11-01"), q("2025-01-01", "2025-09-30", 6, "2026-11-01"),
      q("2026-07-01", "2026-09-30", 3.61, "2026-11-01"),
    ];
    const f2 = extractFundamentals(cf)!;
    expect(f2.splits).toEqual([{ factor: 25, effective_before: "2026-11-01", evidence: 2 }]);
    expect(f2.annual.at(-1)!.eps_diluted).toBeCloseTo(106 / 25, 6);
    expect(f2.annual.at(-1)!.shares_diluted).toBe(94 * 25);
    expect(f2.quarters.find((x) => x.end === "2025-09-30")!.eps_diluted).toBe(3.38);
    // croissance du BPA inchangée : les deux bornes sont ajustées du même facteur
    expect(computeMetrics(f2, false).eps_cagr_5y).toBeCloseTo((106 / 101) ** (1 / 5) - 1, 6);
  });
  it("une seule période divergente ne suffit pas à déclarer un split", () => {
    const cf = fixture();
    cf.facts["us-gaap"].EarningsPerShareDiluted.units["USD/shares"].push(q("2025-07-01", "2025-09-30", 2, "2025-11-01"), q("2025-07-01", "2025-09-30", 1, "2026-11-01"));
    expect(extractFundamentals(cf)!.splits).toEqual([]);
  });
  it("aucune donnée exploitable → null, pas de valeur inventée", () => {
    expect(extractFundamentals({ cik: 2, entityName: "Vide", facts: { dei: {} } })).toBeNull();
  });
});

describe("événements SEC", () => {
  const j = {
    name: "Société Test", tickers: ["TST"], exchanges: ["NYSE"], sic: "3571", sicDescription: "Electronic Computers", fiscalYearEnd: "1231",
    filings: { recent: {
      accessionNumber: ["0000000001-26-000010", "0000000001-26-000009", "0000000001-26-000008", "0000000001-25-000001"],
      filingDate: ["2026-11-01", "2026-10-30", "2026-10-29", "2024-01-01"],
      reportDate: ["", "2026-09-30", "", ""],
      form: ["4", "10-Q", "8-K", "8-K"],
      primaryDocument: ["x.xml", "tst-10q.htm", "tst-8k.htm", "old.htm"],
      primaryDocDescription: ["", "10-Q", "8-K", "8-K"],
      items: ["", "", "2.02,9.01", "8.01"],
    } },
  };
  it("filtre les formulaires utiles et construit les liens", () => {
    const r = parseIssuerSubmissions(j, "0000000001", "2025-01-01");
    expect(r.events.map((e) => e.form)).toEqual(["10-Q", "8-K"]);
    expect(r.events[1].url).toBe("https://www.sec.gov/Archives/edgar/data/1/000000000126000008/tst-8k.htm");
    expect(r.lastReport).toBe("0000000001-26-000009");
    expect(r.profile.sic).toBe("3571");
    expect(describeItems(r.events[1].items)).toEqual(["Résultats et situation financière", "États financiers et pièces jointes"]);
  });
});

describe("OpenFIGI et tickers", () => {
  it("retient la ligne composite US et normalise le ticker", () => {
    const m = interpretFigi("084670702", { data: [{ ticker: "BRK/B", exchCode: "UN", figi: "X1" }, { ticker: "BRK/B", exchCode: "US", figi: "X2", compositeFIGI: "C2", securityType: "Common Stock" }] });
    expect(m).toMatchObject({ ticker: "BRK-B", figi: "X2", composite_figi: "C2", map_status: "mapped" });
    expect(interpretFigi("000000000", { warning: "No identifier found." }).map_status).toBe("no_match");
    expect(interpretFigi("000000000", { error: "Invalid idValue" }).map_status).toBe("error");
  });
  it("index SEC ticker → CIK", () => {
    const idx = tickerIndex({ "0": { cik_str: 1067983, ticker: "BRK-B", title: "BERKSHIRE HATHAWAY INC" } });
    expect(idx.get("BRK-B")!.cik).toBe("0001067983");
    expect(normTicker("brk.b")).toBe("BRK-B");
    expect(finnhubSymbol("BRK-B")).toBe("BRK.B");
  });
});

describe("OpenFIGI : cotation US uniquement au second passage", () => {
  it("refuse un ticker d'une autre place", () => {
    expect(interpretFigi("G0000000X", { data: [{ ticker: "RR", exchCode: "LN" }] }, true).map_status).toBe("no_match");
    expect(interpretFigi("G0000000X", { data: [{ ticker: "RR", exchCode: "LN" }, { ticker: "RYCEY", exchCode: "UV" }] }, true).ticker).toBe("RYCEY");
  });
});
