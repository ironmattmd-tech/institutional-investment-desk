import { describe, expect, it } from "vitest";
import { newsRelevant, matchTerms } from "../src/news";

describe("pertinence des actualités", () => {
  it("nom nettoyé et premier mot distinctif", () => {
    expect(matchTerms("Apple Inc.", "AAPL").phrases).toContain("apple");
    expect(matchTerms("AMERICAN EXPRESS CO", "AXP").phrases).toContain("american express");
    expect(matchTerms("AMERICAN EXPRESS CO", "AXP").phrases).not.toContain("american");
  });
  it("garde les articles qui nomment la société", () => {
    expect(newsRelevant("Apple Stock Is Expensive. Don't Sell It.", null, "Apple Inc.", "AAPL")).toBe(true);
    expect(newsRelevant("Evercore calls it a super staple", "Analysts at Evercore ISI raised their view on Apple.", "Apple Inc.", "AAPL")).toBe(true);
    expect(newsRelevant("Top movers: AAPL, MSFT", null, "Apple Inc.", "AAPL")).toBe(true);
    expect(newsRelevant("Booking Holdings Announces a Massive 25-for-1 Stock Split", null, "Booking Holdings Inc.", "BKNG")).toBe(true);
    expect(newsRelevant("Berkshire trims stake", null, "BERKSHIRE HATHAWAY INC DEL", "BRK.B")).toBe(true);
  });
  it("écarte les articles hors sujet", () => {
    expect(newsRelevant("Why Did Bitcoin Fall Harder Than Ethereum on Quantum Fears?", "Tom Lee explains crypto moves.", "Apple Inc.", "AAPL")).toBe(false);
    expect(newsRelevant("Brave Sues Google Over Alleged Antitrust Violations", "", "Apple Inc.", "AAPL")).toBe(false);
    expect(newsRelevant("Pineapple prices soar", "", "Apple Inc.", "AAPL")).toBe(false);
    expect(newsRelevant("Turn ON the lights", "", "ON Semiconductor Corp", "ON")).toBe(false);
    expect(newsRelevant("Buy $ON now", "", "ON Semiconductor Corp", "ON")).toBe(true);
  });
});
