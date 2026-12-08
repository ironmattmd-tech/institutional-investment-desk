import { describe, it, expect } from "vitest";
import { parseClassifications, signedPoints, userPrompt } from "../src/sentiment";

const items = [
  { id: "a", ticker: "AAPL", company: "Apple", headline: "Apple beats estimates", summary: null },
  { id: "b", ticker: "MSFT", company: "Microsoft", headline: "Top 10 stocks", summary: "x" },
];

describe("sentiment", () => {
  it("lit un tableau JSON entouré de texte et normalise les libellés", () => {
    const r = parseClassifications(`Here: [{"i":0,"direction":"bullish","impact":"importante","topic":"résultats","rationale":"BPA au-dessus"},{"i":1,"direction":"Neutral","impact":"negligible"}] done`, items);
    expect(r).toEqual([
      { id: "a", direction: "bullish", impact: "importante", topic: "résultats", rationale: "BPA au-dessus" },
      { id: "b", direction: "neutre", impact: "négligeable", topic: null, rationale: null },
    ]);
  });
  it("ignore les entrées invalides", () => {
    expect(parseClassifications(`[{"i":5,"direction":"bullish","impact":"importante"},{"i":0,"direction":"up","impact":"importante"}]`, items)).toEqual([]);
    expect(parseClassifications("pas de JSON", items)).toEqual([]);
  });
  it("points signés", () => {
    expect(signedPoints("bearish", "importante")).toBe(-3);
    expect(signedPoints("bullish", "significative")).toBe(1);
    expect(signedPoints("neutre", "importante")).toBe(0);
  });
  it("prompt utilisateur numéroté", () => {
    expect(userPrompt(items)).toContain("#1 — company: Microsoft (MSFT)");
  });
});
