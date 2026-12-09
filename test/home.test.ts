import { describe, it, expect } from "vitest";
import { call, testEnv as env } from "./helpers";

describe("GET /api/v1/home", () => {
  it("résume l'univers, les mouvements et les convergences", async () => {
    const conv = JSON.stringify({ period: "2026-09-30", holders: [{ name: "Gérant A", weight: 0.08, change: "nouvelle", previous_weight: null }, { name: "Gérant B", weight: 0.01, change: "renforcée" }] });
    const sum = JSON.stringify({ holders_n: 3, avg_weight: 0.05, max_weight: 0.08 });
    await env.DB.prepare("INSERT INTO companies (cik, ticker, name, conviction_json, conviction_summary_json, updated_at) VALUES ('0000000099', 'ZZZ', 'Zed Corp', ?, ?, '2026-12-09')").bind(conv, sum).run();
    const r = await call("/api/v1/home");
    expect(r.status).toBe(200);
    const b: any = await r.json();
    expect(b.counts.stocks).toBe(1);
    expect(b.counts.convergences).toBe(1);
    expect(b.counts.period).toBe("2026-09-30");
    expect(b.moves).toEqual([expect.objectContaining({ ticker: "ZZZ", investor: "Gérant A", change: "nouvelle", weight: 0.08 })]);
    expect(b.convergences[0]).toEqual(expect.objectContaining({ ticker: "ZZZ", holders_n: 3 }));
  });
});
