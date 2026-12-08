/**
 * Outils purs du backtest des portefeuilles clones 13F (voir docs/BACKTEST_PROTOCOL.md).
 * Séries de cours, calendrier de formation, simulation à pondération égale, statistiques.
 */

export interface Series {
  d: string[];          // dates (AAAA-MM-JJ), croissantes
  c: number[];          // clôture ajustée des splits (Yahoo « close »)
  a: number[];          // clôture ajustée des splits et dividendes (Yahoo « adjclose »)
  splits: { date: string; f: number }[]; // f = actions après / actions avant
}

/** Indice de la dernière date ≤ date, ou -1. */
export function idxAtOrBefore(s: Pick<Series, "d">, date: string): number {
  let lo = 0, hi = s.d.length - 1, r = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (s.d[m] <= date) { r = m; lo = m + 1; } else hi = m - 1; }
  return r;
}

/** Cours non ajusté à une date : clôture Yahoo × produit des splits postérieurs. */
export function unadjustedClose(s: Series, date: string): number | null {
  const i = idxAtOrBefore(s, date);
  if (i < 0) return null;
  const f = s.splits.filter((x) => x.date > s.d[i]).reduce((p, x) => p * x.f, 1);
  return s.c[i] * f;
}

/** Produit des splits dans l'intervalle ]from, to]. */
export const splitProduct = (s: Series, from: string, to: string) => s.splits.filter((x) => x.date > from && x.date <= to).reduce((p, x) => p * x.f, 1);

export function addDays(iso: string, n: number): string {
  const t = Date.parse(iso + "T00:00:00Z") + n * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

/** Fins de trimestre de start à end inclus. */
export function quarterEnds(start: string, end: string): string[] {
  const out: string[] = [];
  let [y, q] = [Number(start.slice(0, 4)), Math.ceil(Number(start.slice(5, 7)) / 3)];
  for (;;) {
    const m = q * 3;
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const p = `${y}-${String(m).padStart(2, "0")}-${String(last).padStart(2, "0")}`;
    if (p > end) break;
    if (p >= start) out.push(p);
    q++; if (q > 4) { q = 1; y++; }
  }
  return out;
}

/** Date de formation : premier jour de bourse ≥ fin de période + lagDays. */
export function formationDate(calendar: string[], period: string, lagDays = 46): string | null {
  const target = addDays(period, lagDays);
  let lo = 0, hi = calendar.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (calendar[m] < target) lo = m + 1; else hi = m; }
  return lo < calendar.length ? calendar[lo] : null;
}

export const mean = (x: number[]) => (x.length ? x.reduce((s, v) => s + v, 0) / x.length : NaN);
export function sd(x: number[]): number {
  if (x.length < 2) return NaN;
  const m = mean(x);
  return Math.sqrt(x.reduce((s, v) => s + (v - m) ** 2, 0) / (x.length - 1));
}
export const tstat = (x: number[]) => mean(x) / (sd(x) / Math.sqrt(x.length));

function ranks(x: number[]): number[] {
  const o = x.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0]);
  const r = new Array<number>(x.length);
  for (let i = 0; i < o.length;) {
    let j = i; while (j + 1 < o.length && o[j + 1][0] === o[i][0]) j++;
    for (let k = i; k <= j; k++) r[o[k][1]] = (i + j) / 2;
    i = j + 1;
  }
  return r;
}
/** Corrélation de rang de Spearman (ex aequo moyennés). */
export function spearman(x: number[], y: number[]): number {
  if (x.length !== y.length || x.length < 3) return NaN;
  const rx = ranks(x), ry = ranks(y), mx = mean(rx), my = mean(ry);
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < x.length; i++) { num += (rx[i] - mx) * (ry[i] - my); dx += (rx[i] - mx) ** 2; dy += (ry[i] - my) ** 2; }
  return dx && dy ? num / Math.sqrt(dx * dy) : NaN;
}

/** Rendement total d'une série entre deux dates (cours figé au dernier connu si la série s'arrête). */
export function totalReturn(s: Series, from: string, to: string): number | null {
  const i = idxAtOrBefore(s, from), j = idxAtOrBefore(s, to);
  if (i < 0 || j < 0) return null;
  return s.a[j] / s.a[i] - 1;
}

export interface SimResult {
  nav: { d: string; v: number }[];        // valeur quotidienne, base 1
  periods: { from: string; to: string; ret: number; n: number; turnover: number }[];
}

/**
 * Simulation à pondération égale, rééquilibrée à chaque date de formation.
 * books[k] = titres détenus de dates[k] à dates[k+1] (le dernier jusqu'à la fin du calendrier).
 * Coût : costBps × Σ|Δpoids| au rééquilibrage (achat initial compris). Portefeuille vide = trésorerie à 0 %.
 */
export function simulate(calendar: string[], dates: string[], books: string[][], px: Map<string, Series>, costBps = 10): SimResult {
  const nav: SimResult["nav"] = [];
  const periods: SimResult["periods"] = [];
  let v = 1;
  let prevW = new Map<string, number>();
  for (let k = 0; k < dates.length; k++) {
    const from = dates[k], to = k + 1 < dates.length ? dates[k + 1] : calendar[calendar.length - 1];
    if (to <= from) break;
    const names = books[k].filter((t) => px.has(t) && idxAtOrBefore(px.get(t)!, from) >= 0);
    const w = names.length ? 1 / names.length : 0;
    const target = new Map(names.map((t) => [t, w]));
    let turnover = 0;
    for (const t of new Set([...target.keys(), ...prevW.keys()])) turnover += Math.abs((target.get(t) ?? 0) - (prevW.get(t) ?? 0));
    if (k === 0 && !names.length) turnover = 0;
    v *= 1 - (costBps / 10_000) * turnover;
    const start = v;
    const base = names.map((t) => { const s = px.get(t)!; return s.a[idxAtOrBefore(s, from)]; });
    if (!nav.length) nav.push({ d: from, v });
    const i0 = calendar.indexOf(from), i1 = calendar.indexOf(to);
    let growth = new Array(names.length).fill(1);
    for (let i = i0 + 1; i <= i1; i++) {
      const day = calendar[i];
      growth = names.map((t, j) => { const s = px.get(t)!; const ii = idxAtOrBefore(s, day); return s.a[ii] / base[j]; });
      const g = names.length ? growth.reduce((a, x) => a + x * w, 0) : 1;
      nav.push({ d: day, v: start * g });
    }
    const gEnd = names.length ? growth.reduce((a, x) => a + x * w, 0) : 1;
    v = start * gEnd;
    prevW = new Map(names.map((t, j) => [t, (growth[j] * w) / gEnd]));
    periods.push({ from, to, ret: v / (start / (1 - (costBps / 10_000) * turnover)) - 1, n: names.length, turnover });
  }
  return { nav, periods };
}

export interface PerfStats { cagr: number; vol: number; sharpe: number; maxdd: number; years: number; total: number }
export function perfStats(nav: { d: string; v: number }[]): PerfStats {
  const r: number[] = [];
  for (let i = 1; i < nav.length; i++) r.push(nav[i].v / nav[i - 1].v - 1);
  const years = (Date.parse(nav[nav.length - 1].d) - Date.parse(nav[0].d)) / (365.25 * 86_400_000);
  const total = nav[nav.length - 1].v / nav[0].v;
  let peak = -Infinity, maxdd = 0;
  for (const p of nav) { peak = Math.max(peak, p.v); maxdd = Math.min(maxdd, p.v / peak - 1); }
  const vol = sd(r) * Math.sqrt(252);
  return { cagr: total ** (1 / years) - 1, vol, sharpe: (mean(r) * 252) / vol, maxdd, years, total: total - 1 };
}

/** Excès trimestriels a − b, statistiques usuelles. */
export function excessStats(a: number[], b: number[]) {
  const e = a.map((x, i) => x - b[i]);
  return { n: e.length, mean: mean(e), sd: sd(e), t: tstat(e), hit: e.filter((x) => x > 0).length / e.length };
}
