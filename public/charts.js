/* Institutional Desk — graphiques SVG maison (v0.10), sans bibliothèque.
   Chaque graphique répond à une question précise ; les valeurs exactes restent dans les infobulles et les tableaux.
   Couleurs : laiton = accent neutre ; vert/rouge réservés aux hausses/baisses. */
(() => {
  'use strict';
  const esc = (s) => (s ?? '').toString().replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v) => typeof v === 'number' && Number.isFinite(v);
  const pc = (v, d = 1) => (num(v) ? (v * 100).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }) + ' %' : '—');
  const SERIES = ['#C9A227', '#8FB3D9', '#D98E73', '#A7C4A0', '#B49BD6'];
  const empty = (msg = 'Historique insuffisant.') => `<div class="muted" style="padding:18px 0">${esc(msg)}</div>`;

  /** Radar des piliers (valeurs 0–1). */
  function radar(axes, { size = 240 } = {}) {
    const n = axes.length, M = 46, c = size / 2 + M, R = size / 2 - 30;
    const pt = (i, r) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / n; return [c + Math.cos(a) * r, c + Math.sin(a) * r]; };
    const rings = [0.25, 0.5, 0.75, 1].map((k) => `<polygon points="${axes.map((_, i) => pt(i, R * k).join(',')).join(' ')}" fill="none" stroke="#263955"/>`).join('');
    const spokes = axes.map((_, i) => { const [x, y] = pt(i, R); return `<line x1="${c}" y1="${c}" x2="${x}" y2="${y}" stroke="#263955"/>`; }).join('');
    const poly = axes.map((a, i) => pt(i, R * (num(a.v) ? Math.max(0.03, a.v) : 0)).join(',')).join(' ');
    const labels = axes.map((a, i) => { const [x, y] = pt(i, R + 20); return `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="middle" class="ctick">${esc(a.l)}</text><text x="${x}" y="${y + 12}" text-anchor="middle" class="ctick" style="fill:#E2C76A">${num(a.v) ? Math.round(a.v * 100) : 'n.d.'}</text>`; }).join('');
    const dots = axes.map((a, i) => num(a.v) ? `<circle cx="${pt(i, R * Math.max(0.03, a.v))[0]}" cy="${pt(i, R * Math.max(0.03, a.v))[1]}" r="3" fill="#E2C76A"><title>${esc(a.l)} : ${Math.round(a.v * 100)}ᵉ centile</title></circle>` : '').join('');
    return `<svg viewBox="0 0 ${size + 2 * M} ${size + 2 * M}" class="chart" style="max-width:${size + 2 * M}px;margin:auto">${rings}${spokes}<polygon points="${poly}" fill="rgba(201,162,39,.22)" stroke="#C9A227" stroke-width="2"/>${dots}${labels}</svg>`;
  }

  /** Barres annuelles (valeurs positives en laiton, négatives en rouge). */
  function bars(series, { fmt = (v) => v, h = 150, W = 520 } = {}) {
    const pts = series.filter((p) => num(p.v));
    if (pts.length < 2) return empty();
    const pad = 24, bw = (W - pad * 2) / series.length;
    const max = Math.max(0, ...pts.map((p) => p.v)), min = Math.min(0, ...pts.map((p) => p.v)), span = max - min || 1;
    const y = (v) => 10 + (max - v) / span * (h - 34);
    return `<svg viewBox="0 0 ${W} ${h}" class="chart"><defs><linearGradient id="gb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E2C76A"/><stop offset="1" stop-color="#9C7C17"/></linearGradient></defs>${series.map((p, i) => {
      if (!num(p.v)) return '';
      const x0 = pad + i * bw + bw * 0.16, top = Math.min(y(p.v), y(0)), hh = Math.max(Math.abs(y(p.v) - y(0)), 1);
      return `<g class="hov" opacity=".88"><rect x="${x0}" y="${top}" width="${bw * 0.68}" height="${hh}" rx="3" fill="${p.v >= 0 ? 'url(#gb)' : '#E07A6F'}"><title>${esc(p.l)} : ${esc(fmt(p.v))}</title></rect></g><text x="${x0 + bw * 0.34}" y="${h - 6}" text-anchor="middle" class="ctick">${esc(p.l)}</text>`;
    }).join('')}<line x1="${pad}" x2="${W - pad}" y1="${y(0)}" y2="${y(0)}" stroke="#30476A"/><text x="${W - pad}" y="${y(max) - 2}" text-anchor="end" class="ctick">${esc(fmt(max))}</text></svg>`;
  }

  /** Courbes multiples sur un axe commun. sets = [{name, pts:[{l,v}]}] ; fmt pour l'axe et les infobulles. */
  function lines(sets, { h = 190, W = 560, fmt = (v) => v, zero = false } = {}) {
    const labels = [...new Set(sets.flatMap((s) => s.pts.map((p) => p.l)))].sort();
    const all = sets.flatMap((s) => s.pts.map((p) => p.v)).filter(num);
    if (labels.length < 2 || !all.length) return empty();
    const padL = 44, padR = 14, top = 10, bot = 24;
    let max = Math.max(...all), min = Math.min(...all); if (zero) { max = Math.max(0, max); min = Math.min(0, min); }
    const span = max - min || 1;
    const X = (l) => padL + labels.indexOf(l) / (labels.length - 1) * (W - padL - padR), Y = (v) => top + (max - v) / span * (h - top - bot);
    const grid = [0, 0.5, 1].map((k) => { const v = max - k * span; return `<line x1="${padL}" x2="${W - padR}" y1="${Y(v)}" y2="${Y(v)}" stroke="#20324D"/><text x="${padL - 6}" y="${Y(v) + 3}" text-anchor="end" class="ctick">${esc(fmt(v))}</text>`; }).join('');
    const z = min < 0 && max > 0 ? `<line x1="${padL}" x2="${W - padR}" y1="${Y(0)}" y2="${Y(0)}" stroke="#4A5F80" stroke-dasharray="3 3"/>` : '';
    const body = sets.map((s, i) => {
      const p = s.pts.filter((q) => num(q.v));
      return `<polyline fill="none" stroke="${SERIES[i % SERIES.length]}" stroke-width="2.2" stroke-linejoin="round" points="${p.map((q) => `${X(q.l)},${Y(q.v)}`).join(' ')}"/>` +
        p.map((q) => `<circle cx="${X(q.l)}" cy="${Y(q.v)}" r="3" fill="${SERIES[i % SERIES.length]}"><title>${esc(s.name)} ${esc(q.l)} : ${esc(fmt(q.v))}</title></circle>`).join('');
    }).join('');
    const xl = labels.map((l, i) => (labels.length > 12 && i % 2 ? '' : `<text x="${X(l)}" y="${h - 6}" text-anchor="middle" class="ctick">${esc(l)}</text>`)).join('');
    return `<svg viewBox="0 0 ${W} ${h}" class="chart">${grid}${z}${body}${xl}</svg><div class="legend">${sets.map((s, i) => `<span><i style="background:${SERIES[i % SERIES.length]}"></i>${esc(s.name)}</span>`).join('')}</div>`;
  }

  /** Barres horizontales (classement). items = [{l, v, sub, ticker}] */
  function hbars(items, { fmt = (v) => v, max } = {}) {
    if (!items.length) return empty('Aucune donnée.');
    const m = max ?? Math.max(...items.map((i) => i.v));
    return `<div class="hbars">${items.map((i) => `<div class="barrow" style="grid-template-columns:minmax(120px,1.2fr) 2fr 48px" title="${esc(i.sub || '')}"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${i.ticker ? `<a href="#" data-ticker="${esc(i.ticker)}" class="tlink">${esc(i.l)}</a>` : esc(i.l)}</span><div class="bar" style="height:8px"><i style="width:${Math.max(2, Math.round(100 * i.v / (m || 1)))}%"></i></div><b style="text-align:right">${esc(fmt(i.v))}</b></div>`).join('')}</div>`;
  }

  /** Treemap « squarified » : la surface de chaque bloc = poids dans le portefeuille. */
  function treemap(items, { W = 900, H = 380, color = () => '#C9A227', label = (d) => d.l, tip = (d) => d.l } = {}) {
    const data = items.filter((d) => num(d.v) && d.v > 0).sort((a, b) => b.v - a.v);
    if (!data.length) return empty('Aucune position.');
    const total = data.reduce((s, d) => s + d.v, 0);
    const scaled = data.map((d) => ({ ...d, a: d.v / total * W * H }));
    const out = [];
    let rect = { x: 0, y: 0, w: W, h: H }, row = [], i = 0;
    const worst = (r, side) => { const s = r.reduce((t, d) => t + d.a, 0); const mx = Math.max(...r.map((d) => d.a)), mn = Math.min(...r.map((d) => d.a)); return Math.max(side * side * mx / (s * s), (s * s) / (side * side * mn)); };
    const layout = (r) => {
      const s = r.reduce((t, d) => t + d.a, 0);
      if (rect.w >= rect.h) { const cw = s / rect.h; let y = rect.y; for (const d of r) { const hh = d.a / cw; out.push({ ...d, x: rect.x, y, w: cw, h: hh }); y += hh; } rect = { x: rect.x + cw, y: rect.y, w: rect.w - cw, h: rect.h }; }
      else { const rh = s / rect.w; let x = rect.x; for (const d of r) { const ww = d.a / rh; out.push({ ...d, x, y: rect.y, w: ww, h: rh }); x += ww; } rect = { x: rect.x, y: rect.y + rh, w: rect.w, h: rect.h - rh }; }
    };
    while (i < scaled.length) {
      const side = Math.min(rect.w, rect.h), d = scaled[i];
      if (!row.length || worst(row.concat(d), side) <= worst(row, side)) { row.push(d); i++; } else { layout(row); row = []; }
    }
    if (row.length) layout(row);
    return `<svg viewBox="0 0 ${W} ${H}" class="chart tm">${out.map((d) => {
      const big = d.w > 70 && d.h > 34, mid = d.w > 44 && d.h > 20;
      return `<g class="hov"${d.ticker ? ` data-ticker="${esc(d.ticker)}"` : ''}><rect x="${d.x}" y="${d.y}" width="${d.w}" height="${d.h}" rx="3" fill="${color(d)}"><title>${esc(tip(d))}</title></rect>${mid ? `<text x="${d.x + 6}" y="${d.y + 15}">${esc(label(d)).slice(0, Math.floor(d.w / 7))}</text>` : ''}${big ? `<text x="${d.x + 6}" y="${d.y + 29}" style="font-weight:400">${pc(d.v)}</text>` : ''}</g>`;
    }).join('')}</svg>`;
  }

  /** Courbe de concentration : poids cumulé selon le rang. */
  function concentration(weights, { W = 420, h = 170 } = {}) {
    const w = weights.filter(num).sort((a, b) => b - a);
    if (w.length < 2) return empty('Pas assez de positions.');
    let c = 0; const cum = w.map((v) => (c += v));
    const n = Math.min(w.length, 50), X = (i) => 36 + i / (n - 1) * (W - 50), Y = (v) => 10 + (1 - v) * (h - 34);
    const pts = cum.slice(0, n).map((v, i) => `${X(i)},${Y(v)}`).join(' ');
    const mark = (k) => (k <= n ? `<circle cx="${X(k - 1)}" cy="${Y(cum[k - 1])}" r="3.5" fill="#E2C76A"><title>Top ${k} : ${pc(cum[k - 1], 0)}</title></circle><text x="${X(k - 1) + 6}" y="${Y(cum[k - 1]) + 14}" class="ctick">top ${k} · ${pc(cum[k - 1], 0)}</text>` : '');
    return `<svg viewBox="0 0 ${W} ${h}" class="chart">${[0, 0.5, 1].map((v) => `<line x1="36" x2="${W - 14}" y1="${Y(v)}" y2="${Y(v)}" stroke="#20324D"/><text x="30" y="${Y(v) + 3}" text-anchor="end" class="ctick">${v * 100} %</text>`).join('')}
<polygon points="${X(0)},${Y(0)} ${pts} ${X(n - 1)},${Y(0)}" fill="rgba(201,162,39,.12)"/><polyline points="${pts}" fill="none" stroke="#C9A227" stroke-width="2.2"/>${mark(5)}${mark(10)}<text x="${W - 14}" y="${h - 6}" text-anchor="end" class="ctick">rang des positions →</text></svg>`;
  }

  /** Heatmap lignes × colonnes ; cells[r][c] = valeur 0–1 (ou null). */
  function heatmap(rows, cols, cells, { fmt = (v) => v, maxV, rowHead = '' } = {}) {
    if (!rows.length || !cols.length) return empty('Aucune donnée.');
    const m = maxV ?? Math.max(...cells.flat().filter(num), 0.0001);
    const col = (v) => { if (!num(v) || v <= 0) return '#132238'; const t = Math.min(1, Math.sqrt(v / m)); return `rgba(201,162,39,${(0.18 + 0.82 * t).toFixed(2)})`; };
    return `<div class="tablewrap"><table class="hm"><thead><tr><th>${esc(rowHead)}</th>${cols.map((c) => `<th class="r" title="${esc(c.title || c.l)}">${esc(c.l)}</th>`).join('')}</tr></thead><tbody>${rows.map((r, i) => `<tr><td style="white-space:nowrap">${r.ticker ? `<a href="#" data-ticker="${esc(r.ticker)}" class="tlink">${esc(r.l)}</a>` : esc(r.l)}${r.sub ? ` <span class="muted">${esc(r.sub)}</span>` : ''}</td>${cols.map((c, j) => { const v = cells[i][j]; return `<td class="c" style="background:${col(v)}" title="${esc(r.l)} — ${esc(c.title || c.l)} : ${num(v) ? esc(fmt(v)) : 'non détenu'}"></td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`;
  }

  /** Nuage de points : x, y en 0–1, r selon size ; clic → fiche. */
  function scatter(pts, { W = 900, h = 380, xl = '', yl = '', tip = (p) => p.l } = {}) {
    const p = pts.filter((d) => num(d.x) && num(d.y));
    if (p.length < 3) return empty('Pas assez de points (cours Finnhub requis pour la valorisation).');
    const L = 46, R = 16, T = 14, B = 34;
    const X = (v) => L + v * (W - L - R), Y = (v) => T + (1 - v) * (h - T - B);
    const smax = Math.max(1, ...p.map((d) => d.s || 0));
    const quad = `<rect x="${X(0.5)}" y="${Y(1)}" width="${X(1) - X(0.5)}" height="${Y(0.5) - Y(1)}" fill="rgba(201,162,39,.06)"/><text x="${X(1) - 6}" y="${Y(1) + 14}" text-anchor="end" class="ctick" style="fill:#E2C76A">qualité haute · prix attractif</text>`;
    const grid = [0, 0.5, 1].map((v) => `<line x1="${X(0)}" x2="${X(1)}" y1="${Y(v)}" y2="${Y(v)}" stroke="#20324D"/><line x1="${X(v)}" x2="${X(v)}" y1="${Y(0)}" y2="${Y(1)}" stroke="#20324D"/><text x="${X(v)}" y="${h - 18}" text-anchor="middle" class="ctick">${v * 100}</text><text x="${L - 8}" y="${Y(v) + 3}" text-anchor="end" class="ctick">${v * 100}</text>`).join('');
    const dots = p.sort((a, b) => (b.s || 0) - (a.s || 0)).map((d) => {
      const r = 3 + 9 * Math.sqrt((d.s || 0) / smax);
      return `<g class="hov" opacity=".78" data-ticker="${esc(d.ticker)}"><circle cx="${X(d.x)}" cy="${Y(d.y)}" r="${r}" fill="${d.hi ? '#E2C76A' : 'rgba(143,179,217,.75)'}" stroke="#0F1B2D" stroke-width="1"><title>${esc(tip(d))}</title></circle>${d.hi || r > 9 ? `<text x="${X(d.x) + r + 2}" y="${Y(d.y) + 3}" class="ctick" style="fill:#D9D2C1">${esc(d.l)}</text>` : ''}</g>`;
    }).join('');
    return `<svg viewBox="0 0 ${W} ${h}" class="chart">${quad}${grid}${dots}<text x="${(L + W - R) / 2}" y="${h - 3}" text-anchor="middle" class="ctick">${esc(xl)} →</text><text x="12" y="${(T + h - B) / 2}" transform="rotate(-90 12 ${(T + h - B) / 2})" text-anchor="middle" class="ctick">${esc(yl)} →</text></svg>`;
  }

  /** Avant / maintenant par gérant (barres jumelées). items=[{l, now, before}] */
  function pairs(items, { fmt = pc } = {}) {
    if (!items.length) return empty('Aucun gérant à ≥ 1 %.');
    const m = Math.max(...items.flatMap((i) => [i.now, i.before]).filter(num), 0.0001);
    return items.map((i) => `<div class="barrow" style="grid-template-columns:minmax(120px,1.3fr) 2fr 92px" title="${esc(i.l)} : ${esc(fmt(i.now))}${num(i.before) ? ' (avant ' + esc(fmt(i.before)) + ')' : ' (nouvelle)'}"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(i.l)}</span><div><div class="bar" style="height:7px;margin-bottom:3px"><i style="width:${Math.round(100 * (i.now || 0) / m)}%"></i></div><div class="bar" style="height:4px;background:transparent"><i style="width:${Math.round(100 * (i.before || 0) / m)}%;background:#4A5F80"></i></div></div><b style="text-align:right">${esc(fmt(i.now))}${num(i.before) && num(i.now) ? ` <span class="${i.now > i.before ? 'green' : i.now < i.before ? 'red' : 'muted'}" style="font-weight:400">${i.now > i.before ? '▲' : i.now < i.before ? '▼' : '='}</span>` : ''}</b></div>`).join('') + '<div class="legend"><span><i style="background:#C9A227"></i>dernier trimestre</span><span><i style="background:#4A5F80"></i>trimestre précédent</span></div>';
  }

  const skel = (el, n = 5, block = false) => { if (!el) return; el.className = 'skel'; el.innerHTML = (block ? '<i class="blk"></i>' : '') + '<i></i>'.repeat(n); };

  window.Charts = { radar, bars, lines, hbars, treemap, concentration, heatmap, scatter, pairs, skel, SERIES };
})();
