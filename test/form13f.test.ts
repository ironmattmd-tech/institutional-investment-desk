import { describe, expect, it } from "vitest";
import { normPeriod, parseCover, parseInfoTable, totalCheck, valueUnitFor } from "../src/sec/form13f";

// Documents SYNTHÉTIQUES au format de l'EDGAR XML Technical Specification (identifiants fictifs).
const COVER = `<?xml version="1.0"?>
<edgarSubmission xmlns="http://www.sec.gov/edgar/thirteenffiler">
  <headerData><submissionType>13F-HR/A</submissionType></headerData>
  <formData>
    <coverPage>
      <reportCalendarOrQuarter>09-30-2026</reportCalendarOrQuarter>
      <isAmendment>true</isAmendment><amendmentNo>1</amendmentNo>
      <amendmentInfo><amendmentType>RESTATEMENT</amendmentType></amendmentInfo>
      <filingManager><name>FICTIF CAPITAL &amp; CO</name></filingManager>
      <reportType>13F HOLDINGS REPORT</reportType>
    </coverPage>
    <summaryPage><tableEntryTotal>3</tableEntryTotal><tableValueTotal>1600</tableValueTotal></summaryPage>
  </formData>
</edgarSubmission>`;

const TABLE = `<?xml version="1.0"?>
<ns1:informationTable xmlns:ns1="http://www.sec.gov/edgar/document/thirteenf/informationtable">
  <ns1:infoTable>
    <ns1:nameOfIssuer>FICTIF CORP</ns1:nameOfIssuer><ns1:titleOfClass>COM</ns1:titleOfClass>
    <ns1:cusip>test00001</ns1:cusip><ns1:value>1000</ns1:value>
    <ns1:shrsOrPrnAmt><ns1:sshPrnamt>10</ns1:sshPrnamt><ns1:sshPrnamtType>SH</ns1:sshPrnamtType></ns1:shrsOrPrnAmt>
    <ns1:investmentDiscretion>SOLE</ns1:investmentDiscretion>
    <ns1:votingAuthority><ns1:Sole>10</ns1:Sole><ns1:Shared>0</ns1:Shared><ns1:None>0</ns1:None></ns1:votingAuthority>
  </ns1:infoTable>
  <ns1:infoTable>
    <ns1:nameOfIssuer>FICTIF CORP</ns1:nameOfIssuer><ns1:titleOfClass>CALL</ns1:titleOfClass>
    <ns1:cusip>TEST00001</ns1:cusip><ns1:value>500</ns1:value>
    <ns1:shrsOrPrnAmt><ns1:sshPrnamt>5</ns1:sshPrnamt><ns1:sshPrnamtType>SH</ns1:sshPrnamtType></ns1:shrsOrPrnAmt>
    <ns1:putCall>Call</ns1:putCall><ns1:investmentDiscretion>SOLE</ns1:investmentDiscretion>
    <ns1:votingAuthority><ns1:Sole>0</ns1:Sole><ns1:Shared>0</ns1:Shared><ns1:None>0</ns1:None></ns1:votingAuthority>
  </ns1:infoTable>
  <infoTable>
    <nameOfIssuer>FICTIF BOND &amp; CO</nameOfIssuer><titleOfClass>NOTE 5%</titleOfClass>
    <cusip>TEST00002</cusip><value>100</value>
    <shrsOrPrnAmt><sshPrnamt>100,000</sshPrnamt><sshPrnamtType>PRN</sshPrnamtType></shrsOrPrnAmt>
    <investmentDiscretion>DFND</investmentDiscretion><otherManager>1</otherManager>
    <votingAuthority><Sole>0</Sole><Shared>0</Shared><None>0</None></votingAuthority>
  </infoTable>
</ns1:informationTable>`;

describe("page de garde 13F", () => {
  it("lit type, période, amendement, totaux", () => {
    expect(parseCover(COVER)).toEqual({
      submission_type: "13F-HR/A", report_period: "2026-09-30", is_amendment: true, amendment_type: "RESTATEMENT",
      amendment_number: "1", report_type: "13F HOLDINGS REPORT", table_entry_total: 3, table_value_total: 1600,
      filing_manager_name: "FICTIF CAPITAL & CO",
    });
  });
  it("amendement absent ou inconnu → null, jamais deviné", () => {
    const c = parseCover(COVER.replace("<amendmentInfo><amendmentType>RESTATEMENT</amendmentType></amendmentInfo>", ""));
    expect(c.amendment_type).toBeNull();
  });
  it("normPeriod accepte MM-DD-YYYY et ISO, refuse le reste", () => {
    expect(normPeriod("12-31-2025")).toBe("2025-12-31");
    expect(normPeriod("2025-12-31")).toBe("2025-12-31");
    expect(normPeriod("31/12/2025")).toBeNull();
  });
});

describe("information table 13F", () => {
  const rows = parseInfoTable(TABLE);
  it("lit toutes les lignes, avec ou sans préfixe d'espace de noms", () => {
    expect(rows).toHaveLength(3);
    expect(rows.map((r) => r.ordinal)).toEqual([0, 1, 2]);
  });
  it("normalise CUSIP, put/call et type SH/PRN", () => {
    expect(rows[0]).toMatchObject({ cusip: "TEST00001", put_call: null, share_type: "SH", value_reported: 1000, voting_sole: 10 });
    expect(rows[1]).toMatchObject({ put_call: "CALL", class_title: "CALL" });
    expect(rows[2]).toMatchObject({ issuer_name: "FICTIF BOND & CO", share_type: "PRN", shares_or_principal: 100000, other_manager: "1" });
  });
  it("contrôle somme vs total déclaré", () => {
    expect(totalCheck(rows, 1600)).toEqual({ sum: 1600, declared: 1600, ok: true });
    expect(totalCheck(rows, 3000).ok).toBe(false);
    expect(totalCheck(rows, null).ok).toBeNull();
  });
  it("refuse une ligne sans CUSIP", () => {
    expect(() => parseInfoTable("<infoTable><nameOfIssuer>X</nameOfIssuer></infoTable>")).toThrow(/CUSIP/);
  });
  it("valeur illisible → null (pas zéro)", () => {
    const r = parseInfoTable(TABLE.replace("<ns1:value>1000</ns1:value>", "<ns1:value>n/a</ns1:value>"));
    expect(r[0].value_reported).toBeNull();
  });
});

describe("unité de valeur", () => {
  it("bascule au 2023-01-03", () => {
    expect(valueUnitFor("2023-01-02")).toBe("USD_THOUSANDS");
    expect(valueUnitFor("2023-01-03")).toBe("USD");
  });
});
