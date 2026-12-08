import { describe, it, expect } from "vitest";
import { quarterEnds, formationDate, spearman, simulate, perfStats, unadjustedClose, idxAtOrBefore, type Series } from "../src/backtest";

const cal = ["2024-01-02", "2024-01-03", "2024-01-04", "2024-01-05", "2024-01-08"];
const ser = (a: number[], d = cal): Series => ({ d, c: a, a, splits: [] });

describe("backtest", () => {
  it("fins de trimestre et date de formation à +46 jours", () => {
    expect(quarterEnds("2013-06-30", "2014-01-15")).toEqual(["2013-06-30", "2013-09-30", "2013-12-31"]);
    expect(formationDate(["2013-08-14", "2013-08-15", "2013-08-16"], "2013-06-30")).toBe("2013-08-15");
    expect(formationDate(["2013-08-14", "2013-08-16"], "2013-06-30")).toBe("2013-08-16");
  });
  it("Spearman : monotone = 1, inverse = -1", () => {
    expect(spearman([1, 2, 3, 4], [10, 20, 30, 100])).toBeCloseTo(1);
    expect(spearman([1, 2, 3, 4], [4, 3, 2, 1])).toBeCloseTo(-1);
  });
  it("cours non ajusté = clôture × splits postérieurs", () => {
    const s: Series = { d: ["2020-01-02", "2021-01-04"], c: [25, 30], a: [25, 30], splits: [{ date: "2020-08-31", f: 4 }] };
    expect(unadjustedClose(s, "2020-03-31")).toBe(100);
    expect(unadjustedClose(s, "2021-03-31")).toBe(30);
    expect(idxAtOrBefore(s, "2019-12-31")).toBe(-1);
  });
  it("simulation équipondérée, coûts et titre radié figé", () => {
    const px = new Map([["A", ser([100, 110, 121, 121, 133.1])], ["B", ser([50, 50, 25], cal.slice(0, 3))]]);
    const r = simulate(cal, [cal[0], cal[2]], [["A", "B"], ["A"]], px, 0);
    // Période 1 : A +21 %, B −50 % → (1.21 + 0.5) / 2 = 0.855
    expect(r.periods[0].ret).toBeCloseTo(-0.145);
    // Période 2 : A seul, +10 %
    expect(r.periods[1].ret).toBeCloseTo(0.1);
    expect(r.nav[r.nav.length - 1].v).toBeCloseTo(0.855 * 1.1);
    const withCost = simulate(cal, [cal[0]], [["A"]], px, 10);
    expect(withCost.nav[0].v).toBeCloseTo(0.999);
    expect(perfStats(r.nav).maxdd).toBeLessThan(0);
  });
});
