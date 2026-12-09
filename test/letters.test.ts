import { describe, expect, it } from "vitest";
import { ncsrDiscussion, parse13DHtml, parse13DXml } from "../src/sec/letters";

describe("13D", () => {
  it("XML : société, CUSIP, date, Item 4", () => {
    const x = `<edgarSubmission><formData><coverPageHeader><dateOfEvent>11/19/2026</dateOfEvent><issuerInfo><issuerCusips><issuerCusipNumber>090043100</issuerCusipNumber></issuerCusips><issuerName>BILL Holdings, Inc.</issuerName></issuerInfo></coverPageHeader><items1To7><item4><transactionPurpose>The Reporting Persons believe the shares are undervalued &amp; intend to engage with management.</transactionPurpose></item4></items1To7></formData></edgarSubmission>`;
    expect(parse13DXml(x)).toEqual({ issuer_name: "BILL Holdings, Inc.", issuer_cusip: "090043100", event_date: "2026-11-19", purpose: "The Reporting Persons believe the shares are undervalued & intend to engage with management." });
  });
  it("HTML : Item 4 jusqu'à Item 5", () => {
    const r = parse13DHtml("<p>CUSIP No. 12345A106</p><p>Item 4. Purpose of Transaction</p><p>Undervalued.</p><p>Item 5. Interest</p>");
    expect(r.purpose).toBe("Undervalued.");
    expect(r.issuer_cusip).toBe("12345A106");
  });
});

describe("N-CSR", () => {
  it("sections de discussion du gérant", () => {
    const filler = "x ".repeat(1000);
    const h = `<p>Sequoia Fund</p><p>Management&#8217;s Discussion of Fund Performance</p><p>We added Accenture.</p>${filler}<p>Other Fund Investor Class</p><p>Management's Discussion of Fund Performance</p><p>We sold Jacobs.</p>`;
    const d = ncsrDiscussion(h)!;
    expect(d).toContain("We added Accenture.");
    expect(d).toContain("We sold Jacobs.");
    expect(d).toContain("[Other Fund]");
  });
  it("aucun commentaire : null", () => expect(ncsrDiscussion("<p>Schedule of Investments</p>")).toBeNull());
});

import { matchTicker, normName, parseTheses, verifiedQuote } from "../src/theses";
describe("thèses", () => {
  const body = "We added modestly to our existing investment in Ashtead Group PLC because rental demand remains strong.";
  it("citation gardée seulement si présente mot pour mot", () => {
    expect(verifiedQuote("added modestly to our existing investment", body)).toBe("added modestly to our existing investment");
    expect(verifiedQuote("we doubled our Ashtead stake", body)).toBeNull();
  });
  it("tableau N-CSR : postures valides seulement", () => {
    const t = parseTheses(`Voici : [{"company":"Ashtead Group PLC","stance":"renforcement","summary":"Renforcée.","quote":"added modestly to our existing investment"},{"company":"X","stance":"buy","summary":"?"}]`, body, null);
    expect(t).toEqual([{ company: "Ashtead Group PLC", stance: "renforcement", summary: "Renforcée.", quote: "added modestly to our existing investment" }]);
  });
  it("13D : objet unique, société imposée", () => {
    const t = parseTheses(`{"stance":"activisme","summary":"Veut des sièges.","quote":""}`, body, "BILL Holdings, Inc.");
    expect(t[0]).toMatchObject({ company: "BILL Holdings, Inc.", stance: "activisme", quote: null });
  });
  it("rapprochement : CUSIP puis nom", () => {
    const list = [{ ticker: "BILL", name: "BILL Holdings, Inc.", cusip6: "090043" }, { ticker: "ACN", name: "Accenture plc", cusip6: "G1151C" }, { ticker: "GOOGL", name: "Alphabet Inc.", cusip6: "02079K" }];
    expect(matchTicker("whatever", "090043100", list)).toBe("BILL");
    expect(matchTicker("Accenture PLC", null, list)).toBe("ACN");
    expect(matchTicker("Alphabet", null, list)).toBe("GOOGL");
    expect(matchTicker("Rolls-Royce", null, list)).toBeNull();
    expect(normName("The Walt Disney Company")).toBe("walt disney");
  });
});
