/* Institutional Desk — vues Actions, Fiche, Comparer, Actualités (v0.9).
   Toutes les données viennent de l'API ; rien n'est saisi ni importé localement.
   Le score affiché est un outil de tri relatif à l'univers suivi, pas une recommandation. */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const C = window.Charts;
  const L = (t, cls) => C.logo(t, null, cls);
  const esc = (s) => (s ?? '').toString().replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? esc(u) : '#');
  const num = (v) => typeof v === 'number' && Number.isFinite(v);
  const pc = (v, d = 1) => (num(v) ? (v * 100).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }) + ' %' : '—');
  const x = (v, d = 1) => (num(v) ? v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—');
  const money = (v, cur = 'USD') => {
    if (!num(v)) return '—';
    const a = Math.abs(v), s = cur === 'USD' ? ' $' : ' ' + cur;
    if (a >= 1e12) return (v / 1e12).toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + ' T' + s;
    if (a >= 1e9) return (v / 1e9).toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + ' Md' + s;
    if (a >= 1e6) return (v / 1e6).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' M' + s;
    return v.toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + s;
  };
  const date = (s) => (s ? new Date(s.length <= 10 ? s + 'T12:00:00Z' : s).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
  const tone = (v, good = 0) => (num(v) ? (v > good ? 'green' : v < good ? 'red' : '') : '');
  async function api(path) {
    const r = await fetch(path, { credentials: 'same-origin' });
    if (r.status === 401) { location.href = '/login?next=' + encodeURIComponent(location.pathname); throw new Error('Session expirée'); }
    const b = await r.json().catch(() => null);
    if (!r.ok) throw new Error(b?.error?.message || 'HTTP ' + r.status);
    return b;
  }
  const ITEMS = { '1.01': 'Accord important', '1.02': "Fin d'accord", '2.01': 'Acquisition / cession', '2.02': 'Résultats', '2.03': 'Nouvelle dette', '2.05': 'Restructuration', '2.06': 'Dépréciation', '3.02': "Émission d'actions", '4.01': "Changement d'auditeur", '4.02': 'Comptes à ne plus utiliser', '5.01': 'Changement de contrôle', '5.02': 'Dirigeants', '5.03': 'Statuts', '5.07': 'Vote AG', '7.01': 'Communication Reg FD', '8.01': 'Autre événement', '9.01': 'Pièces jointes' };
  const FORMS = { '10-K': 'Rapport annuel', '10-K/A': 'Rapport annuel (amendé)', '10-Q': 'Rapport trimestriel', '20-F': 'Rapport annuel (étranger)', '40-F': 'Rapport annuel (Canada)', '6-K': 'Communication (étranger)', 'DEF 14A': 'Convocation AG', '8-K': 'Événement', '8-K/A': 'Événement (amendé)' };
  const evLabel = (e) => { const it = (e.items || '').split(',').map((s) => s.trim()).filter((s) => s && s !== '9.01').map((s) => ITEMS[s] || 'Item ' + s); return (FORMS[e.form] || e.form) + (it.length ? ' — ' + it.join(', ') : ''); };
  const isResults = (e) => /2\.02/.test(e.items || '') || ['10-K', '10-Q', '20-F', '40-F'].includes(e.form);

  /* ---------- Données de l'univers et score de tri ---------- */
  let U = null, uPromise = null;
  const PILLARS = [
    ['quality', 'Qualité', 30, 'Rentabilité du capital (ROIC 5 ans, ROE pour les financières), marge opérationnelle moyenne, conversion du résultat en cash'],
    ['growth', 'Croissance', 20, 'CAGR 5 ans du chiffre d\'affaires et du BPA, nombre d\'années de hausse du CA'],
    ['safety', 'Solidité', 15, 'Dette nette / FCF (bas = mieux), évolution du nombre d\'actions (rachats = mieux)'],
    ['conviction', 'Conviction', 20, 'Nombre de gérants à ≥ 1 %, poids moyen, présence dans leur top 10, mouvements du trimestre'],
    ['value', 'Valorisation', 15, 'Rendement FCF et rendement bénéficiaire sur la capitalisation (cours Finnhub requis)'],
  ];
  const weights = Object.fromEntries(PILLARS.map((p) => [p[0], p[2]]));
  try { Object.assign(weights, JSON.parse(localStorage.getItem('iid.weights') || '{}')); } catch (e) { /* stockage indisponible */ }

  function valuation(r) {
    const m = r.metrics, q = r.quote;
    if (!m || !q || !num(q.market_cap_usd) || m.currency !== 'USD' || !m.ttm) return {};
    const cap = q.market_cap_usd, t = m.ttm;
    return {
      cap, fcf_yield: num(t.fcf) ? t.fcf / cap : null, earnings_yield: num(t.net_income) ? t.net_income / cap : null,
      pe: num(t.net_income) && t.net_income > 0 ? cap / t.net_income : null,
      shareholder_yield: num(m.shareholder_yield_base) ? m.shareholder_yield_base / cap : null,
    };
  }
  function components(r) {
    const m = r.metrics || {}, c = r.conviction || {}, v = valuation(r);
    const cap = (val, hi) => (num(val) ? Math.min(val, hi) : null);
    return {
      quality: [r.is_financial ? m.roe_avg_5y : m.roic_avg_5y, r.is_financial ? null : m.op_margin_avg_5y, r.is_financial ? null : cap(m.fcf_conversion_5y, 1.5)],
      growth: [m.revenue_cagr_5y, m.eps_cagr_5y, num(m.revenue_up_years_5) ? m.revenue_up_years_5 : null],
      safety: [r.is_financial ? null : (num(m.net_debt) && m.net_debt <= 0 ? -1 : num(m.net_debt_to_fcf) ? -m.net_debt_to_fcf : null), num(m.share_cagr_5y) ? -m.share_cagr_5y : null],
      conviction: [c.holders_n, c.avg_weight, c.top10_n, num(c.new_n) ? c.new_n + c.added_n - c.reduced_n - c.exited_n : null],
      value: [v.fcf_yield, v.earnings_yield],
    };
  }
  function rankAll(rows) {
    const comp = rows.map(components);
    const pctl = {};
    for (const p of PILLARS) {
      const n = comp[0]?.[p[0]].length || 0;
      for (let k = 0; k < n; k++) {
        const vals = comp.map((c) => c[p[0]][k]).filter(num).sort((a, b) => a - b);
        comp.forEach((c, i) => {
          const v = c[p[0]][k];
          if (!num(v) || vals.length < 5) return;
          let lo = 0, hi = vals.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (vals[mid] < v) lo = mid + 1; else hi = mid; }
          let up = lo; while (up < vals.length && vals[up] === v) up++;
          ((pctl[i] ??= {})[p[0]] ??= []).push((lo + up) / 2 / (vals.length - 1 || 1));
        });
      }
    }
    rows.forEach((r, i) => {
      r.pillars = {};
      for (const p of PILLARS) { const a = pctl[i]?.[p[0]]; r.pillars[p[0]] = a && a.length ? a.reduce((s, v) => s + v, 0) / a.length : null; }
      r.val = valuation(r);
    });
    scoreAll(rows);
  }
  function scoreAll(rows) {
    for (const r of rows) {
      let s = 0, w = 0, n = 0;
      for (const p of PILLARS) { const v = r.pillars[p[0]], wt = Number(weights[p[0]]) || 0; if (num(v) && wt > 0) { s += v * wt; w += wt; n++; } }
      r.score = n >= 3 && w > 0 ? (s / w) * 100 : null;
    }
  }
  function loadUniverse() {
    uPromise ??= api('/api/v1/stocks').then((b) => { U = b; for (const r of b.rows) if (r.logo) C.LOGOS[r.ticker] = r.logo; rankAll(b.rows); return b; }).catch((e) => { uPromise = null; throw e; });
    return uPromise;
  }
  const byTicker = (t) => U?.rows.find((r) => r.ticker === t);

  /* ---------- Navigation ---------- */
  const activeView = () => document.querySelector('#nav button.active')?.dataset.view;
  function showView(id) { const b = document.querySelector(`#nav button[data-view="${id}"]`); if (b && activeView() !== id) { routing = true; b.click(); routing = false; } window.scrollTo({ top: 0 }); }
  let routing = false;
  function route() {
    const h = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
    const [v, arg] = h.split('/');
    closeDrawer();
    if (v === 'action' && arg) { showView('stock'); if (current !== arg.toUpperCase()) renderStock(arg.toUpperCase()); return; }
    if (v && document.querySelector(`#nav button[data-view="${v}"]`)) showView(v);
    else if (!v) showView('hub');
  }
  const go = (hash) => { if (location.hash === hash) route(); else location.hash = hash; };
  const openView = (id) => go('#/' + id);
  window.openStock = (t) => { current = null; go('#/action/' + encodeURIComponent(t.toUpperCase())); };
  window.addEventListener('hashchange', route);
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-ticker]');
    if (a) {
      e.preventDefault();
      // Dans le screener : aperçu rapide sans quitter la page ; ailleurs : fiche complète.
      if (a.closest('#stocks') && !a.closest('#drawer')) openDrawer(a.dataset.ticker); else window.openStock(a.dataset.ticker);
      return;
    }
    // Lignes de portefeuille / Smart Money : CUSIP → fiche si l'émetteur est suivi.
    const td = e.target.closest('#pfBody td, #smartResults td');
    if (td && U) {
      const m = (td.closest('tr')?.innerText || '').match(/CUSIP\s+([0-9A-Z]{9})/);
      const hit = m && U.rows.find((r) => r.cusip6 === m[1].slice(0, 6));
      if (hit) window.openStock(hit.ticker);
    }
  });
  document.querySelectorAll('#nav button').forEach((b) => b.addEventListener('click', () => {
    const v = b.dataset.view;
    if (!routing) { const want = v === 'stock' && current ? '#/action/' + current : '#/' + v; if (location.hash !== want) history.pushState(null, '', want); }
    if (v === 'stocks') renderStocks();
    if (v === 'compare') renderCompare();
    document.body.classList.toggle('onhub', v === 'hub');
    if (v === 'hub') renderHub();
    if (v === 'feed') renderFeed();
    if (v === 'signals') renderSignals();
    if (v === 'stock' && !current) renderStock(null);
  }));
  const tickerLink = (t, label) => `<a href="#" data-ticker="${esc(t)}" class="tlink">${esc(label ?? t)}</a>`;
  const bar = (v) => num(v) ? `<span class="pbar"><i style="width:${Math.round(v * 100)}%"></i></span>` : '<span class="muted">—</span>';
  const tag = (t, cls = '') => `<span class="tag ${cls}">${esc(t)}</span>`;

  /* ---------- Actualités classées (INTERPRÉTATION automatique) et conviction ---------- */
  const DIRL = { bullish: ['▲ Bullish', 'greenbg'], bearish: ['▼ Bearish', 'redbg'], neutre: ['● Neutre', ''] };
  const IMPN = { 'importante': 3, 'significative': 2, 'négligeable': 1 };
  const nBadge = (n) => n.direction
    ? `${tag(DIRL[n.direction]?.[0] || n.direction, DIRL[n.direction]?.[1] || '')} <span class="nimp nimp${IMPN[n.impact] || 1}" title="Poids de l'information : interprétation automatique (modèle de langage)">${'●'.repeat(IMPN[n.impact] || 1)}${'○'.repeat(3 - (IMPN[n.impact] || 1))} ${esc(n.impact || '')}</span>`
    : '<span class="tag" title="Pas encore classée par le modèle">Non classée</span>';
  const nItem = (n, withT) => `<div class="feeditem nitem ${n.impact === 'négligeable' || n.direction === 'neutre' ? 'nminor' : ''}">${withT ? `${L(n.ticker, 'sm')} ${tickerLink(n.ticker)} ` : ''}${nBadge(n)}<div style="margin-top:4px"><a href="${safeUrl(n.url)}" target="_blank" rel="noopener noreferrer">${esc(n.headline)}</a></div>${n.rationale ? `<div class="nwhy">${esc(n.rationale)}${n.topic ? ` · <span class="muted">${esc(n.topic)}</span>` : ''}</div>` : ''}<div class="feedmeta">${esc(n.publisher || '')} · ${date(n.published_at)}</div></div>`;
  const PTS = { 'importante': 3, 'significative': 1, 'négligeable': 0 };
  const signed = (n) => n.direction === 'bullish' ? PTS[n.impact] || 0 : n.direction === 'bearish' ? -(PTS[n.impact] || 0) : 0;
  function tally(news) {
    const t = { bi: 0, bs: 0, ri: 0, rs: 0, minor: 0, nc: 0, net: 0 };
    for (const n of news) {
      if (!n.direction) { t.nc++; continue; }
      if (n.direction === 'bullish' && n.impact === 'importante') t.bi++; else if (n.direction === 'bullish' && n.impact === 'significative') t.bs++;
      else if (n.direction === 'bearish' && n.impact === 'importante') t.ri++; else if (n.direction === 'bearish' && n.impact === 'significative') t.rs++; else t.minor++;
      t.net += signed(n);
    }
    return t;
  }
  /** Règle affichée telle quelle : forte = ≥ 3 gérants à ≥ 1 % ou un gérant à ≥ 10 % ; moyenne = 2 gérants ou un à ≥ 5 %. */
  const convLevel = (c) => !c || !c.holders_n ? null : (c.holders_n >= 3 || c.max_weight >= 0.10) ? 'forte' : (c.holders_n >= 2 || c.max_weight >= 0.05) ? 'moyenne' : 'faible';
  const CONV_RULE = 'Conviction forte : au moins 3 gérants suivis à ≥ 1 % du portefeuille, ou un gérant à ≥ 10 %. Moyenne : 2 gérants, ou un à ≥ 5 %. Faible : sinon.';
  const convTag = (c) => { const l = convLevel(c); return l ? `<span class="tag ${l === 'forte' ? 'goldbg' : l === 'moyenne' ? '' : 'dimbg'}" title="${esc(CONV_RULE)}">Conviction ${l}</span>` : '<span class="muted">—</span>'; };
  const sumW = (holders) => (holders || []).reduce((a, h) => a + (h.weight || 0), 0);
  function reading(level, net) {
    if (level === 'forte' && net <= -3) return ['À vérifier : informations négatives importantes sur une conviction forte', 'red'];
    if (level === 'forte' && net >= 3) return ['Les informations vont dans le sens des gérants', 'green'];
    if (level !== 'forte' && net >= 3) return ['Informations positives, peu de gérants engagés', 'amber'];
    if (level !== 'forte' && net <= -3) return ['Informations négatives, exposition limitée des gérants', 'muted'];
    return ['Pas de signal net', 'muted'];
  }
  const tallyLine = (t) => `<span class="green">▲ ${t.bi} imp. · ${t.bs} sig.</span> &nbsp; <span class="red">▼ ${t.ri} imp. · ${t.rs} sig.</span> &nbsp; <span class="muted">${t.minor} mineures${t.nc ? ' · ' + t.nc + ' non classées' : ''}</span>`;

  /* ---------- Panneau d'aperçu (screener) ---------- */
  function openDrawer(t) {
    const r = byTicker(t); if (!r) { window.openStock(t); return; }
    const m = r.metrics || {}, c = r.conviction || {}, v = r.val || {};
    const k = (l, val) => `<div class="card mini"><div class="klabel">${l}</div><div class="kvalue sm">${val}</div></div>`;
    $('drawerBody').innerHTML = `<div class="eyebrow">${esc(r.sector || '')}</div><div class="who" style="margin:10px 0 4px">${L(r.ticker, 'lg')}<div class="nm"><h2 style="font-family:var(--display);margin:0;font-size:22px">${esc(r.name)}</h2><div class="muted">${esc(r.ticker)}${num(r.quote?.price) ? ' · ' + x(r.quote.price, 2) + ' $' : ''}</div></div><div style="margin-left:auto">${C.ring(r.score, { size: 58, stroke: 6 })}</div></div>
${C.radar(PILLARS.map((p) => ({ l: p[1], v: r.pillars[p[0]] })), { size: 250 })}
<div class="grid" style="grid-template-columns:1fr 1fr;gap:10px">${k(r.is_financial ? 'ROE 5 ans' : 'ROIC 5 ans', pc(r.is_financial ? m.roe_avg_5y : m.roic_avg_5y))}${k('CA 5 ans / an', `<span class="${tone(m.revenue_cagr_5y)}">${pc(m.revenue_cagr_5y)}</span>`)}${k('Marge op. 5 ans', pc(m.op_margin_avg_5y))}${k('Rendement FCF', pc(v.fcf_yield))}${k('P/E glissant', x(v.pe, 1))}${k('Capitalisation', money(v.cap))}</div>
<div class="feedmeta" style="margin:12px 0">${c.holders_n || 0} gérant(s) à ≥ 1 %${c.top10_n ? ', dont ' + c.top10_n + ' en top 10' : ''}${c.new_n ? ' · ' + c.new_n + ' nouvelle(s) position(s)' : ''}${c.added_n ? ' · ' + c.added_n + ' renforcement(s)' : ''}${c.reduced_n ? ' · ' + c.reduced_n + ' allègement(s)' : ''}</div>
<div class="filters"><button class="btn" id="drOpen">Ouvrir la fiche complète →</button><button class="btn" id="drPick">${picked.has(r.ticker) ? 'Retirer de la comparaison' : 'Ajouter à la comparaison'}</button></div>`;
    $('drOpen').onclick = () => window.openStock(r.ticker);
    $('drPick').onclick = () => { if (picked.has(r.ticker)) picked.delete(r.ticker); else if (picked.size < 4) picked.add(r.ticker); drawStocks(); openDrawer(r.ticker); };
    $('drawer').classList.add('open'); $('drawerShade').classList.add('open'); $('drawer').setAttribute('aria-hidden', 'false');
  }
  function closeDrawer() { $('drawer')?.classList.remove('open'); $('drawerShade')?.classList.remove('open'); $('drawer')?.setAttribute('aria-hidden', 'true'); }
  window.tickerForCusip = (cusip) => (U && cusip ? U.rows.find((r) => r.cusip6 === String(cusip).slice(0, 6))?.ticker : undefined);
  window.deskUniverse = () => loadUniverse();

  /* ---------- Vue Actions (screener) ---------- */
  const sel = { q: '', sector: '', minHolders: 1, noFin: false, moves: false, sort: 'score', dir: -1 };
  const picked = new Set();
  async function renderStocks() {
    const box = $('stocksBody');
    if (!U) skel(box, 8);
    try { await loadUniverse(); } catch (e) { box.className = 'empty'; box.textContent = 'Erreur : ' + e.message; return; }
    box.className = '';
    const sectors = [...new Set(U.rows.map((r) => r.sector).filter(Boolean))].sort();
    $('stkSector').innerHTML = '<option value="">Tous les secteurs</option>' + sectors.map((s) => `<option${s === sel.sector ? ' selected' : ''}>${esc(s)}</option>`).join('');
    $('stkWeights').innerHTML = PILLARS.map((p) => `<label class="wlab" title="${esc(p[3])}">${p[1]} <input type="range" min="0" max="50" step="5" value="${weights[p[0]]}" data-w="${p[0]}"> <b>${weights[p[0]]}</b></label>`).join('');
    $('stkNotice').innerHTML = `${esc(U.notice)}${U.market_notice ? '<br><b>' + esc(U.market_notice) + '</b>' : ''}`;
    drawStocks();
  }
  function drawStocks() {
    const q = sel.q.toLowerCase();
    let rows = U.rows.filter((r) => (!q || (r.ticker + ' ' + r.name).toLowerCase().includes(q)) && (!sel.sector || r.sector === sel.sector)
      && (r.conviction?.holders_n ?? 0) >= sel.minHolders && (!sel.noFin || !r.is_financial) && (!sel.moves || (r.conviction?.new_n || 0) + (r.conviction?.added_n || 0) > 0));
    const key = {
      score: (r) => r.score, ticker: (r) => r.ticker, quality: (r) => r.pillars.quality, growth: (r) => r.pillars.growth, safety: (r) => r.pillars.safety,
      conviction: (r) => r.pillars.conviction, value: (r) => r.pillars.value, holders: (r) => r.conviction?.holders_n, roic: (r) => (r.is_financial ? r.metrics?.roe_avg_5y : r.metrics?.roic_avg_5y),
      cagr: (r) => r.metrics?.revenue_cagr_5y, margin: (r) => r.metrics?.op_margin_avg_5y, fcfy: (r) => r.val?.fcf_yield, pe: (r) => r.val?.pe, cap: (r) => r.val?.cap,
    }[sel.sort];
    rows = rows.sort((a, b) => { const va = key(a), vb = key(b); if (va == null && vb == null) return 0; if (va == null) return 1; if (vb == null) return -1; return (va < vb ? -1 : va > vb ? 1 : 0) * sel.dir; });
    const th = (k, label, title = '') => `<th data-sort="${k}" title="${esc(title)}" class="sortable">${label}${sel.sort === k ? (sel.dir < 0 ? ' ▾' : ' ▴') : ''}</th>`;
    $('stkCount').textContent = `${rows.length} / ${U.count} actions`;
    const sc = $('stkScatter');
    if (sc) sc.innerHTML = C.scatter(rows.map((r) => ({ ticker: r.ticker, l: r.ticker, x: r.pillars.value, y: r.pillars.quality, s: r.conviction?.holders_n || 0, hi: num(r.score) && r.score >= 70 })),
      { W: 1200, h: 400, xl: 'Valorisation (centile, haut = moins cher)', yl: 'Qualité (centile)', tip: (p) => { const r = byTicker(p.ticker); return `${r.ticker} — ${r.name}\nQualité ${Math.round(p.y * 100)} · Valorisation ${Math.round(p.x * 100)} · ${p.s} gérant(s) · score ${num(r.score) ? Math.round(r.score) : '—'}`; } });
    $('stkCompare').disabled = picked.size < 2;
    $('stkCompare').textContent = `Comparer (${picked.size}/4)`;
    $('stocksBody').innerHTML = `<div class="tablewrap"><table class="stk"><thead><tr><th></th>${th('ticker', 'Action')}${th('score', 'Score', 'Moyenne pondérée des piliers disponibles (au moins 3), en centile de l\'univers suivi')}${PILLARS.map((p) => th(p[0], p[1], p[3])).join('')}${th('holders', 'Gérants ≥1 %')}<th>Mouvements</th>${th('roic', 'ROIC/ROE 5a')}${th('cagr', 'CA 5a')}${th('margin', 'Marge op. 5a')}${th('fcfy', 'Rdt FCF')}${th('pe', 'P/E')}${th('cap', 'Capi.')}<th>Résultats</th></tr></thead><tbody>${
      rows.map((r) => {
        const c = r.conviction || {}, m = r.metrics || {};
        const mv = [c.new_n ? `<span class="green">+${c.new_n} nouv.</span>` : '', c.added_n ? `<span class="green">${c.added_n} renf.</span>` : '', c.reduced_n ? `<span class="amber">${c.reduced_n} allég.</span>` : '', c.exited_n ? `<span class="red">${c.exited_n} sort.</span>` : ''].filter(Boolean).join(' ') || '<span class="muted">—</span>';
        return `<tr><td><input type="checkbox" data-pick="${esc(r.ticker)}"${picked.has(r.ticker) ? ' checked' : ''}${!picked.has(r.ticker) && picked.size >= 4 ? ' disabled' : ''}></td>
<td><div class="who">${L(r.ticker)}<div class="nm">${tickerLink(r.ticker, r.ticker)}${num(r.quote?.change_pct) ? ` <span class="${tone(r.quote.change_pct)}" style="font-size:11px">${r.quote.change_pct > 0 ? '▲' : '▼'} ${x(Math.abs(r.quote.change_pct), 1)} %</span>` : ''}<div class="feedmeta">${esc(r.name)}${r.status !== 'ok' ? ' · <span class="amber" title="' + esc(r.status_note) + '">données partielles</span>' : ''}</div><div class="feedmeta">${esc(r.sector || '')}</div></div></div></td>
<td>${C.ring(r.score, { size: 44 })}</td>${PILLARS.map((p) => `<td>${bar(r.pillars[p[0]])}</td>`).join('')}
<td>${c.holders_n ?? 0}${c.top10_n ? ` <span class="muted">(${c.top10_n} top 10)</span>` : ''}</td><td>${mv}</td>
<td>${pc(r.is_financial ? m.roe_avg_5y : m.roic_avg_5y)}${r.is_financial ? ' <span class="muted">ROE</span>' : ''}</td><td class="${tone(m.revenue_cagr_5y)}">${pc(m.revenue_cagr_5y)}</td><td>${pc(m.op_margin_avg_5y)}</td>
<td>${pc(r.val.fcf_yield)}</td><td>${x(r.val.pe, 1)}</td><td>${money(r.val.cap)}</td><td>${r.next_earnings ? date(r.next_earnings) : '<span class="muted">—</span>'}</td></tr>`;
      }).join('')}</tbody></table></div>`;
  }
  function bindStocks() {
    $('stkSearch').addEventListener('input', (e) => { sel.q = e.target.value; drawStocks(); });
    $('stkSector').addEventListener('change', (e) => { sel.sector = e.target.value; drawStocks(); });
    $('stkMin').addEventListener('change', (e) => { sel.minHolders = Number(e.target.value); drawStocks(); });
    $('stkNoFin').addEventListener('change', (e) => { sel.noFin = e.target.checked; drawStocks(); });
    $('stkMoves').addEventListener('change', (e) => { sel.moves = e.target.checked; drawStocks(); });
    $('stkWeights').addEventListener('input', (e) => {
      const k = e.target.dataset.w; if (!k) return;
      weights[k] = Number(e.target.value); e.target.nextElementSibling.textContent = e.target.value;
      try { localStorage.setItem('iid.weights', JSON.stringify(weights)); } catch (err) { /* ignore */ }
      scoreAll(U.rows); drawStocks();
    });
    $('stocksBody').addEventListener('click', (e) => {
      const h = e.target.closest('th[data-sort]');
      if (h) { const k = h.dataset.sort; sel.dir = sel.sort === k ? -sel.dir : k === 'ticker' || k === 'pe' ? 1 : -1; sel.sort = k; drawStocks(); }
    });
    $('stocksBody').addEventListener('change', (e) => {
      const t = e.target.dataset.pick; if (!t) return;
      if (e.target.checked) picked.add(t); else picked.delete(t);
      drawStocks();
    });
    $('stkCompare').addEventListener('click', () => { cmp.tickers = [...picked]; openView('compare'); });
  }

  /* ---------- Graphiques : public/charts.js ---------- */
  const bars = (series, { cur = 'USD', pct = false } = {}) => C.bars(series, { fmt: (v) => (pct ? pc(v) : money(v, cur)) });
  const lines = (sets, opt = {}) => C.lines(sets, opt);
  const skel = (el, n, blk) => C.skel(el, n, blk);

  /* ---------- Vue Fiche ---------- */
  let current = null;
  async function renderStock(t) {
    const box = $('stockBody');
    if (!t) { box.className = 'empty'; box.innerHTML = 'Choisis une action dans le screener, un portefeuille, Smart Money ou la recherche ci-dessus.'; return; }
    current = t; skel(box, 10, true);
    let s;
    try { [s] = await Promise.all([api('/api/v1/stocks/' + encodeURIComponent(t)), loadUniverse().catch(() => null)]); }
    catch (e) { box.textContent = 'Erreur : ' + e.message; return; }
    if (current !== t) return;
    box.className = '';
    const m = s.metrics || {}, f = s.fundamentals || {}, cur = s.currency || 'USD', u = byTicker(s.ticker), v = u?.val || {}, q = s.quote;
    const a = (f.annual || []).slice(-10);
    const ev = q && num(q.market_cap_usd) && cur === 'USD' && m.ttm ? (() => { const L = a.at(-1) || {}; const evv = q.market_cap_usd + (L.debt || 0) - (L.cash || 0); return num(m.ttm.operating_income) && m.ttm.operating_income > 0 ? evv / m.ttm.operating_income : null; })() : null;
    const kpi = (label, val, meta = '', cls = '') => `<div class="card mini"><div class="klabel">${label}</div><div class="kvalue sm ${cls}">${val}</div><div class="kmeta">${meta}</div></div>`;
    const conv = s.conviction || {};
    const yr = (r) => (r.fy_end || '').slice(0, 4);
    const row = (label, key, fmt) => `<tr><td>${label}</td>${a.map((r) => `<td>${fmt(r[key], r)}</td>`).join('')}</tr>`;
    const mf = (v) => money(v, cur);
    box.innerHTML = `
<div class="card wide"><div class="sectionhead"><div class="who">${C.logo(s.ticker, s.logo, 'lg')}<div><h3 style="margin:0;font-size:22px">${esc(s.name)} <span class="muted">· ${esc(s.ticker)}</span></h3><div class="feedmeta">${esc(s.sector || 'Secteur non déclaré')} · exercice clos ${esc((s.fiscal_year_end || '').replace(/(\d\d)(\d\d)/, '$2/$1'))} · ${esc(s.taxonomy || '')} ${esc(cur)} · <a href="${safeUrl(s.sec_url)}" target="_blank" rel="noopener">dépôts SEC ↗</a>${s.web_url ? ` · <a href="${safeUrl(s.web_url)}" target="_blank" rel="noopener">site ↗</a>` : ''}</div></div></div>
<div style="text-align:right">${q ? `<div class="kvalue sm">${x(q.price, 2)} USD <span class="${tone(q.change_pct)}">${num(q.change_pct) ? (q.change_pct > 0 ? '+' : '') + x(q.change_pct, 2) + ' %' : ''}</span></div><div class="feedmeta">Capi. ${money(q.market_cap_usd)} · cours du ${date(q.quote_time)} (Finnhub, différé)</div>` : `<div class="feedmeta">${esc(s.market_notice || 'Cours non disponible')}</div>`}</div></div>
${s.status !== 'ok' ? `<div class="notice"><b>Données partielles :</b> ${esc(s.status_note || '')}</div>` : ''}
${u ? `<div class="grid" style="grid-template-columns:minmax(220px,300px) 1fr;align-items:center;gap:20px;margin-top:10px"><div>${C.radar(PILLARS.map((p) => ({ l: p[1], v: u.pillars[p[0]] })))}</div><div><div class="pillars">${PILLARS.map((p) => `<div title="${esc(p[3])}"><span class="klabel">${p[1]}</span>${bar(u.pillars[p[0]])}<span class="muted">${num(u.pillars[p[0]]) ? Math.round(u.pillars[p[0]] * 100) + 'ᵉ centile' : 'n.d.'}</span></div>`).join('')}<div><span class="klabel">Score de tri</span>${C.ring(u.score, { size: 64, stroke: 6 })}</div></div><div class="feedmeta" style="margin-top:12px">Chaque axe est un centile dans l'univers des ${U?.count || ''} actions suivies : 100 = meilleur de l'univers sur ce critère. C'est un classement relatif, pas une note absolue.</div></div></div>` : ''}
</div>
<div class="grid kpis six">
${kpi(s.is_financial ? 'ROE moyen 5 ans' : 'ROIC moyen 5 ans', pc(s.is_financial ? m.roe_avg_5y : m.roic_avg_5y), `dernier exercice ${pc(s.is_financial ? m.roe : m.roic)}`)}
${kpi('CA — croissance annuelle 5 ans', pc(m.revenue_cagr_5y), `3 ans ${pc(m.revenue_cagr_3y)} · hausse ${m.revenue_up_years_5 ?? '—'}/5 ans`, tone(m.revenue_cagr_5y))}
${kpi('BPA dilué — croissance 5 ans', pc(m.eps_cagr_5y), `RN ${pc(m.net_income_cagr_5y)}`, tone(m.eps_cagr_5y))}
${s.is_financial ? kpi('Marge nette', pc(m.net_margin), 'dernier exercice') : kpi('Marge opérationnelle', pc(m.op_margin), `moy. 5 ans ${pc(m.op_margin_avg_5y)} · Δ5a ${num(m.op_margin_change_5y) ? (m.op_margin_change_5y > 0 ? '+' : '') + x(m.op_margin_change_5y * 100, 1) + ' pts' : '—'}`)}
${s.is_financial ? kpi('Actions en circulation', pc(m.share_cagr_5y), 'évolution annuelle 5 ans') : kpi('FCF / résultat net (5 ans)', num(m.fcf_conversion_5y) ? x(m.fcf_conversion_5y, 2) + '×' : '—', `marge FCF ${pc(m.fcf_margin)}`)}
${s.is_financial ? kpi('Prochains résultats', s.next_earnings?.[0] ? date(s.next_earnings[0].report_date) : '—', s.next_earnings?.[0]?.eps_estimate != null ? 'BPA estimé ' + x(s.next_earnings[0].eps_estimate, 2) : '') : kpi('Dette nette', mf(m.net_debt), num(m.net_debt_to_fcf) ? x(m.net_debt_to_fcf, 1) + ' an(s) de FCF' : num(m.net_debt) && m.net_debt < 0 ? 'trésorerie nette' : '')}
${kpi('P/E (12 mois glissants)', x(v.pe, 1), m.ttm ? `RN ${mf(m.ttm.net_income)} au ${date(m.ttm.as_of)}` : '')}
${kpi('Rendement FCF', pc(v.fcf_yield), m.ttm ? `FCF ${mf(m.ttm.fcf)}` : '')}
${kpi('EV / EBIT', x(ev, 1), 'capi. + dette − trésorerie')}
${kpi('Rendement actionnaire', pc(v.shareholder_yield), 'dividendes + rachats / capi.')}
${kpi('Dilution / rachats', pc(m.share_cagr_5y), 'actions diluées, par an sur 5 ans', num(m.share_cagr_5y) ? (m.share_cagr_5y <= 0 ? 'green' : 'amber') : '')}
${kpi('Prochains résultats', s.next_earnings?.[0] ? date(s.next_earnings[0].report_date) : '—', s.next_earnings?.[0] ? [s.next_earnings[0].hour === 'bmo' ? 'avant ouverture' : s.next_earnings[0].hour === 'amc' ? 'après clôture' : '', s.next_earnings[0].eps_estimate != null ? 'BPA estimé ' + x(s.next_earnings[0].eps_estimate, 2) : ''].filter(Boolean).join(' · ') : (s.market_data ? 'non annoncé' : 'calendrier non servi'))}
</div>
<div class="grid two">
<div class="card"><div class="sectionhead"><h3>Chiffre d'affaires</h3><span class="hint">${esc(cur)} · exercices</span></div>${bars(a.map((r) => ({ l: yr(r), v: r.revenue })), { cur })}</div>
<div class="card"><div class="sectionhead"><h3>${s.is_financial ? 'Résultat net' : 'Free cash flow'}</h3><span class="hint">${s.is_financial ? 'RN' : 'flux opérationnel − investissements'}</span></div>${bars(a.map((r) => ({ l: yr(r), v: s.is_financial ? r.net_income : r.fcf })), { cur })}</div>
</div>
<div class="grid two">
<div class="card"><div class="sectionhead"><h3>Marges</h3><span class="hint">% du chiffre d'affaires</span></div>${lines([
  ...(s.is_financial ? [] : [{ name: 'Marge opérationnelle', pts: a.map((r) => ({ l: yr(r), v: num(r.operating_income) && num(r.revenue) && r.revenue ? r.operating_income / r.revenue : null })) }]),
  { name: 'Marge nette', pts: a.map((r) => ({ l: yr(r), v: num(r.net_income) && num(r.revenue) && r.revenue ? r.net_income / r.revenue : null })) },
  ...(s.is_financial ? [] : [{ name: 'Marge FCF', pts: a.map((r) => ({ l: yr(r), v: num(r.fcf) && num(r.revenue) && r.revenue ? r.fcf / r.revenue : null })) }]),
], { fmt: (vv) => pc(vv, 0) })}</div>
<div class="card"><div class="sectionhead"><h3>Poids chez les gérants</h3><span class="hint">13F ${esc(conv.period || '')} VS ${esc(conv.previous_period || '')}</span></div>${C.pairs((conv.holders || []).map((h) => ({ l: h.name, now: h.weight, before: h.previous_weight })))}</div>
</div>
<div class="grid two">
<div class="card"><div class="sectionhead"><h3>BPA dilué</h3><span class="hint">Ajusté des splits · ${esc(cur)}</span></div>${bars(a.map((r) => ({ l: yr(r), v: r.eps_diluted })), { cur })}</div>
<div class="card"><div class="sectionhead"><h3>Actions diluées</h3><span class="hint">Millions · baisse = rachats</span></div>${C.bars(a.map((r) => ({ l: yr(r), v: num(r.shares_diluted) ? r.shares_diluted / 1e6 : null })), { fmt: (vv) => x(vv, 0) + ' M' })}</div>
</div>
<div class="card wide"><div class="sectionhead"><h3>Historique annuel</h3><span class="hint">Reported (10-K / 20-F) · FCF et marges calculés</span></div><div class="tablewrap"><table><thead><tr><th>Exercice</th>${a.map((r) => `<th>${yr(r)}</th>`).join('')}</tr></thead><tbody>
${row('Chiffre d\'affaires', 'revenue', mf)}${row('Résultat opérationnel', 'operating_income', mf)}${row('Marge opérationnelle', 'operating_income', (vv, r) => pc(num(vv) && num(r.revenue) && r.revenue ? vv / r.revenue : null))}${row('Résultat net', 'net_income', mf)}${row('BPA dilué', 'eps_diluted', (vv) => x(vv, 2))}${row('Flux opérationnel', 'cfo', mf)}${row('Investissements', 'capex', (vv) => mf(num(vv) ? -Math.abs(vv) : null))}${row('Free cash flow', 'fcf', mf)}${row('Dividendes versés', 'dividends', mf)}${row('Rachats d\'actions', 'buybacks', mf)}${row('Actions diluées (moy.)', 'shares_diluted', (vv) => num(vv) ? (vv / 1e6).toLocaleString('fr-FR', { maximumFractionDigits: 0 }) + ' M' : '—')}${row('Capitaux propres', 'equity', mf)}${row('Trésorerie', 'cash', mf)}${row('Dette financière', 'debt', mf)}
</tbody></table></div><div class="feedmeta">Source : SEC companyfacts, dernier dépôt pris en compte le ${date(f.last_filed)} · collecte ${date(s.facts_retrieved_at)}.${(f.splits || []).length ? ' BPA et nombres d\'actions ramenés à la base actuelle (split' + (f.splits.length > 1 ? 's' : '') + ' détecté' + (f.splits.length > 1 ? 's' : '') + ' dans les dépôts : ' + f.splits.map((x) => (x.factor >= 1 ? x.factor + ' pour 1' : '1 pour ' + Math.round(1 / x.factor)) + ', publié à partir du ' + date(x.effective_before)).join(' ; ') + ').' : ''} Concepts XBRL : ${esc(Object.entries(f.concepts_used || {}).map(([k, vv]) => k + ' = ' + vv.join(' / ')).join(' ; '))}.</div></div>
<div class="grid two">
<div class="card"><div class="sectionhead"><h3>Derniers trimestres</h3><span class="hint">3 mois · T4 déduit = exercice − 3 trimestres</span></div>${(f.quarters || []).length ? `<table><thead><tr><th>Fin</th><th>CA</th><th>RN</th><th>BPA</th></tr></thead><tbody>${f.quarters.slice().reverse().map((qq) => `<tr><td>${date(qq.end)}${qq.derived_q4 ? ' <span class="muted">(T4 déduit)</span>' : ''}</td><td>${mf(qq.revenue)}</td><td>${mf(qq.net_income)}</td><td>${x(qq.eps_diluted, 2)}</td></tr>`).join('')}</tbody></table>${m.latest_quarter ? `<div class="feedmeta">Dernier trimestre vs même trimestre un an plus tôt : CA <b class="${tone(m.latest_quarter.revenue_yoy)}">${pc(m.latest_quarter.revenue_yoy)}</b> · RN <b class="${tone(m.latest_quarter.net_income_yoy)}">${pc(m.latest_quarter.net_income_yoy)}</b></div>` : ''}` : '<div class="muted">Pas de données trimestrielles XBRL (fréquent pour les émetteurs étrangers en 20-F).</div>'}</div>
<div class="card"><div class="sectionhead"><h3>Gérants suivis</h3><span class="hint">13F au ${esc(conv.period || '—')} · VS ${esc(conv.previous_period || '—')}</span></div>${(conv.holders || []).length ? `<table><thead><tr><th>Gérant</th><th>Poids</th><th>Rang</th><th>Mouvement</th></tr></thead><tbody>${conv.holders.map((h) => `<tr><td>${esc(h.name)}</td><td>${pc(h.weight)}${num(h.previous_weight) ? ' <span class="muted">(avant ' + pc(h.previous_weight) + ')</span>' : ''}</td><td>#${h.rank}</td><td class="${h.change === 'nouvelle' || h.change === 'renforcée' ? 'green' : h.change === 'allégée' ? 'amber' : ''}">${esc(h.change)}${num(h.shares_delta_pct) && h.change !== 'inchangée' ? ' ' + (h.shares_delta_pct > 0 ? '+' : '') + pc(h.shares_delta_pct, 0) : ''}</td></tr>`).join('')}</tbody></table>` : '<div class="muted">Aucun gérant à ≥ 1 %.</div>'}
${(conv.small_holders || []).length ? `<div class="feedmeta">Positions symboliques (&lt; 1 %) : ${conv.small_holders.map((h) => esc(h.name) + ' ' + pc(h.weight, 2)).join(', ')}</div>` : ''}${(conv.exited || []).length ? `<div class="feedmeta red">Absente du dernier dépôt (ne prouve pas une vente) : ${conv.exited.map((h) => esc(h.name) + ' (avant ' + pc(h.previous_weight) + ')').join(', ')}</div>` : ''}</div>
</div>
<div class="grid two">
<div class="card"><div class="sectionhead"><h3>Dépôts SEC récents</h3><span class="hint">Résultats, événements, rapports</span></div>${(s.sec_events || []).length ? s.sec_events.map((e) => `<div class="feeditem"><div><a href="${safeUrl(e.url)}" target="_blank" rel="noopener">${esc(evLabel(e))}</a>${isResults(e) ? ' ' + tag('RÉSULTATS', 'greenbg') : ''}</div><div class="feedmeta">${date(e.filing_date)} · ${esc(e.form)}${e.report_date ? ' · période ' + date(e.report_date) : ''}</div></div>`).join('') : '<div class="muted">Aucun dépôt sur 18 mois.</div>'}</div>
<div class="card"><div class="sectionhead"><h3>Actualités</h3><span class="hint">Finnhub · sens et poids = interprétation automatique</span></div>${s.news === null ? `<div class="muted">${esc(s.market_notice)}</div>` : s.news.length ? (() => { const t = tally(s.news), lv = convLevel(s.conviction_summary), rd = reading(lv, t.net); return `<div class="nsum"><div>${tallyLine(t)}</div><div style="margin-top:6px">${convTag(s.conviction_summary)} <span class="muted">${s.conviction_summary?.holders_n || 0} gérant(s) à ≥ 1 % · poids max ${pc(s.conviction_summary?.max_weight)}</span> · solde des news <b class="${t.net > 0 ? 'green' : t.net < 0 ? 'red' : ''}">${t.net > 0 ? '+' : ''}${t.net}</b></div><div class="${rd[1]}" style="margin-top:4px">${esc(rd[0])}</div></div>` + s.news.map((n) => nItem(n, false)).join(''); })() : '<div class="muted">Aucune actualité collectée.</div>'}</div>
</div>
<div class="card wide"><div class="sectionhead"><h3>Classes d'actions et sources</h3></div><div class="feedmeta">${(s.classes || []).map((c) => `${esc(c.ticker || '?')} · CUSIP ${esc(c.cusip)} ${c.security_type ? '· ' + esc(c.security_type) : ''}`).join(' — ')}</div>
<div class="feedmeta">${Object.values(s.sources || {}).map(esc).join(' · ')}. Les métriques sont calculées par le desk à partir des chiffres déposés ; une métrique sans données suffisantes reste vide plutôt qu'estimée.</div></div>`;
  }

  /* ---------- Vue Comparer ---------- */
  const cmp = { tickers: [] };
  async function renderCompare() {
    const box = $('compareBody');
    $('cmpInput').value = cmp.tickers.join(', ');
    try { await loadUniverse(); $('cmpList').innerHTML = U.rows.map((r) => `<option value="${esc(r.ticker)}">${esc(r.name)}</option>`).join(''); } catch (e) { /* liste facultative */ }
    if (!cmp.tickers.length) { box.className = 'empty'; box.textContent = 'Saisis 2 à 4 tickers, ou coche des actions dans le screener.'; return; }
    skel(box, 8);
    let b;
    try { b = await api('/api/v1/compare?tickers=' + encodeURIComponent(cmp.tickers.join(','))); } catch (e) { box.textContent = 'Erreur : ' + e.message; return; }
    box.className = '';
    const rs = b.rows;
    const line = (label, fn, cls) => `<tr><td>${label}</td>${rs.map((r) => `<td class="${cls ? cls(r) : ''}">${fn(r)}</td>`).join('')}</tr>`;
    const M = (r) => r.metrics || {}, V = (r) => byTicker(r.ticker)?.val || {}, P = (r) => byTicker(r.ticker)?.pillars || {}, C = (r) => r.conviction_summary || {};
    const idx = (r, key) => { const a = (r.fundamentals?.annual || []).slice(-8); const base = a.find((y) => num(y[key]) && y[key] > 0); return a.map((y) => ({ l: (y.fy_end || '').slice(0, 4), v: base && num(y[key]) ? y[key] / base[key] * 100 : null })); };
    box.innerHTML = `${b.missing.length ? `<div class="notice">Hors univers suivi : ${b.missing.map(esc).join(', ')}</div>` : ''}
<div class="card wide"><div class="tablewrap"><table><thead><tr><th></th>${rs.map((r) => `<th><div class="who">${L(r.ticker)}<div class="nm">${tickerLink(r.ticker)}<div class="feedmeta">${esc(r.name)}</div></div></div></th>`).join('')}</tr></thead><tbody>
${line('Secteur', (r) => esc(r.sector || '—'))}
${line('Score de tri', (r) => { const s = byTicker(r.ticker)?.score; return num(s) ? '<b class="score">' + Math.round(s) + '</b>' : '—'; })}
${PILLARS.map((p) => line(p[1], (r) => bar(P(r)[p[0]]))).join('')}
${line('Capitalisation', (r) => money(r.quote?.market_cap_usd))}
${line('CA dernier exercice', (r) => money(M(r).revenue_latest, r.currency || 'USD'))}
${line('CA — croissance 5 ans', (r) => pc(M(r).revenue_cagr_5y), (r) => tone(M(r).revenue_cagr_5y))}
${line('BPA — croissance 5 ans', (r) => pc(M(r).eps_cagr_5y), (r) => tone(M(r).eps_cagr_5y))}
${line('ROIC moyen 5 ans', (r) => r.is_financial ? '<span class="muted">n.p. (financière)</span>' : pc(M(r).roic_avg_5y))}
${line('ROE moyen 5 ans', (r) => pc(M(r).roe_avg_5y))}
${line('Marge opérationnelle (moy. 5 ans)', (r) => pc(M(r).op_margin_avg_5y))}
${line('Marge FCF', (r) => pc(M(r).fcf_margin))}
${line('FCF / résultat net (5 ans)', (r) => num(M(r).fcf_conversion_5y) ? x(M(r).fcf_conversion_5y, 2) + '×' : '—')}
${line('Dette nette / FCF', (r) => num(M(r).net_debt_to_fcf) ? x(M(r).net_debt_to_fcf, 1) + ' an(s)' : num(M(r).net_debt) && M(r).net_debt < 0 ? 'trésorerie nette' : '—')}
${line('Actions (évolution/an, 5 ans)', (r) => pc(M(r).share_cagr_5y))}
${line('P/E glissant', (r) => x(V(r).pe, 1))}
${line('Rendement FCF', (r) => pc(V(r).fcf_yield))}
${line('Gérants ≥ 1 %', (r) => (C(r).holders_n ?? 0) + (C(r).top10_n ? ' (' + C(r).top10_n + ' top 10)' : ''))}
${line('Mouvements du trimestre', (r) => `+${C(r).new_n || 0} / ↑${C(r).added_n || 0} / ↓${C(r).reduced_n || 0} / ×${C(r).exited_n || 0}`)}
${line('Devise des comptes', (r) => esc(r.currency || '—'))}
</tbody></table></div><div class="feedmeta">+ nouvelles · ↑ renforcées · ↓ allégées · × absentes du dernier dépôt. Les ratios de valorisation ne sont calculés que pour des comptes en USD.</div></div>
<div class="grid two"><div class="card"><div class="sectionhead"><h3>Chiffre d'affaires, base 100</h3><span class="hint">Premier exercice commun</span></div>${lines(rs.map((r) => ({ name: r.ticker, pts: idx(r, 'revenue') })), { fmt: (vv) => x(vv, 0) })}</div>
<div class="card"><div class="sectionhead"><h3>Marge opérationnelle</h3></div>${lines(rs.filter((r) => !r.is_financial).map((r) => ({ name: r.ticker, pts: (r.fundamentals?.annual || []).slice(-8).map((y) => ({ l: (y.fy_end || '').slice(0, 4), v: num(y.operating_income) && num(y.revenue) && y.revenue ? y.operating_income / y.revenue : null })) })), { fmt: (vv) => pc(vv, 0) })}</div></div>`;
  }
  function bindCompare() {
    const go = () => { cmp.tickers = [...new Set($('cmpInput').value.toUpperCase().split(/[\s,;]+/).filter(Boolean).map((t) => t.replace(/[./]/g, '-')))].slice(0, 4); renderCompare(); };
    $('cmpGo').addEventListener('click', go);
    $('cmpInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  }

  /* ---------- Vue Actualités ---------- */
  const fd = { days: 14, resultsOnly: false, q: '', dir: 'all', imp: 0 };
  let feedData = null;
  async function renderFeed() {
    const box = $('feedBody');
    skel(box, 8);
    try { feedData = await api('/api/v1/feed?days=' + fd.days); } catch (e) { box.textContent = 'Erreur : ' + e.message; return; }
    box.className = ''; drawFeed();
  }
  function drawFeed() {
    const b = feedData, q = fd.q.toUpperCase();
    const match = (o) => !q || (o.ticker + ' ' + (o.name || '')).toUpperCase().includes(q);
    const ev = b.sec_events.filter((e) => match(e) && (!fd.resultsOnly || isResults(e)));
    $('feedBody').innerHTML = `<div class="grid feed3">
<div class="card"><div class="sectionhead"><h3>Résultats et événements</h3><span class="hint">SEC · ${ev.length}</span></div>${ev.map((e) => `<div class="feeditem">${L(e.ticker, 'sm')} ${tickerLink(e.ticker)} <span class="muted">${esc(e.name)}</span><div><a href="${safeUrl(e.url)}" target="_blank" rel="noopener">${esc(evLabel(e))}</a>${isResults(e) ? ' ' + tag('RÉSULTATS', 'greenbg') : ''}</div><div class="feedmeta">${date(e.filing_date)}</div></div>`).join('') || '<div class="muted">Aucun dépôt sur la période.</div>'}</div>
<div class="card"><div class="sectionhead"><h3>Actualités</h3><span class="hint">Finnhub</span></div>${b.news === null ? `<div class="muted">${esc(b.market_notice)}</div>` : b.news.filter((n) => match(n) && (fd.dir === 'all' || n.direction === fd.dir) && (IMPN[n.impact] || 0) >= fd.imp).map((n) => nItem(n, true)).join('') || '<div class="muted">Aucune actualité.</div>'}</div>
<div class="card"><div class="sectionhead"><h3>Prochains résultats</h3><span class="hint">Calendrier</span></div>${b.upcoming_earnings === null ? `<div class="muted">${esc(b.market_notice)}</div>` : b.upcoming_earnings.filter(match).map((e) => `<div class="feeditem"><b>${date(e.report_date)}</b> ${L(e.ticker, 'sm')} ${tickerLink(e.ticker)} <span class="muted">${esc(e.name)}</span><div class="feedmeta">${e.hour === 'bmo' ? 'avant ouverture' : e.hour === 'amc' ? 'après clôture' : 'horaire non précisé'}${e.eps_estimate != null ? ' · BPA estimé ' + x(e.eps_estimate, 2) : ''}${e.revenue_estimate != null ? ' · CA estimé ' + money(e.revenue_estimate) : ''}</div></div>`).join('') || '<div class="muted">Aucune date annoncée.</div>'}</div></div>`;
  }
  function bindFeed() {
    $('feedDays').addEventListener('change', (e) => { fd.days = Number(e.target.value); renderFeed(); });
    $('feedResults').addEventListener('change', (e) => { fd.resultsOnly = e.target.checked; if (feedData) drawFeed(); });
    $('feedSearch').addEventListener('input', (e) => { fd.q = e.target.value; if (feedData) drawFeed(); });
    $('feedDir').addEventListener('change', (e) => { fd.dir = e.target.value; if (feedData) drawFeed(); });
    $('feedImp').addEventListener('change', (e) => { fd.imp = Number(e.target.value); if (feedData) drawFeed(); });
  }


  /* ---------- Vue News × conviction ---------- */
  const sg = { days: 30, sort: 'attention', q: '' };
  let sigData = null;
  async function renderSignals() {
    const box = $('sigBody');
    skel(box, 8);
    try { sigData = await api('/api/v1/signals?days=' + sg.days); } catch (e) { box.textContent = 'Erreur : ' + e.message; return; }
    box.className = ''; drawSignals();
  }
  function drawSignals() {
    const b = sigData;
    if (!b.market_data) { $('sigBody').innerHTML = `<div class="card muted">${esc(b.market_notice)}</div>`; return; }
    const q = sg.q.toUpperCase();
    const byT = {};
    for (const n of b.news) (byT[n.ticker] ??= []).push(n);
    const rows = b.rows.map((r) => {
      const net = 3 * (r.bull_imp || 0) + (r.bull_sig || 0) - 3 * (r.bear_imp || 0) - (r.bear_sig || 0);
      const lv = convLevel(r.conviction), sw = sumW(r.holders);
      return { ...r, net, lv, sw, rd: reading(lv, net), top: (byT[r.ticker] || [])[0] };
    }).filter((r) => !q || (r.ticker + ' ' + r.name).toUpperCase().includes(q));
    const lvN = { forte: 3, moyenne: 2, faible: 1 };
    const sorters = {
      attention: (a, c) => (lvN[c.lv] || 0) * Math.abs(c.net) + c.sw * 10 * Math.abs(c.net) - ((lvN[a.lv] || 0) * Math.abs(a.net) + a.sw * 10 * Math.abs(a.net)),
      net: (a, c) => c.net - a.net, negative: (a, c) => a.net - c.net, conviction: (a, c) => c.sw - a.sw,
    };
    rows.sort(sorters[sg.sort] || sorters.attention);
    const maxNet = Math.max(3, ...rows.map((r) => Math.abs(r.net))), maxW = Math.max(0.05, ...rows.map((r) => r.sw));
    const cov = b.coverage || {};
    const chart = C.quad(rows.filter((r) => r.net !== 0 || r.sw > 0).map((r) => ({ ticker: r.ticker, l: r.ticker, x: r.net / maxNet, y: r.sw / maxW, s: r.conviction?.holders_n || 0 })),
      { xl: 'Solde des actualités classées (importante = 3, significative = 1)', yl: 'Poids cumulé chez les gérants à ≥ 1 %', tl: 'conviction forte · news négatives', tr: 'conviction forte · news positives',
        tip: (p) => { const r = rows.find((x) => x.ticker === p.ticker); return `${r.ticker} — ${r.name}\nSolde ${r.net > 0 ? '+' : ''}${r.net} · ${r.conviction?.holders_n || 0} gérant(s) ≥ 1 % · poids cumulé ${pc(r.sw)}`; } });
    $('sigBody').innerHTML = `<div class="card" style="background:var(--panel2);margin-bottom:14px"><div class="sectionhead"><h3>Actualités × conviction des gérants</h3><span class="hint">Taille = nombre de gérants · clic = fiche</span></div>${chart}
<div class="feedmeta">${cov.classified || 0} actualités classées sur ${cov.total || 0} sur ${b.days} jours${cov.total && cov.classified < cov.total ? ' (le reste est en cours de classement, les plus récentes d’abord)' : ''}. Le cadran rouge en haut à gauche réunit les idées où les gérants sont très engagés et où l’actualité est négative : c’est là qu’une thèse peut être en train de bouger.</div></div>
<div class="card"><div class="sectionhead"><h3>Tableau de lecture</h3><span class="hint">${rows.length} actions avec actualités classées</span></div><div class="tablewrap"><table><thead><tr><th>Action</th><th>Conviction 13F <span title="${esc(CONV_RULE)}">ⓘ</span></th><th>Gérants à ≥ 1 %</th><th>▲ Bullish</th><th>▼ Bearish</th><th>Solde</th><th>Lecture (règle fixe)</th><th>Dernière information marquante</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${L(r.ticker, 'sm')} ${tickerLink(r.ticker)} <div class="muted" style="font-size:11px;max-width:180px;overflow:hidden;text-overflow:ellipsis">${esc(r.name)}</div></td>
<td>${convTag(r.conviction)}<div class="muted" style="font-size:11px">poids cumulé ${pc(r.sw)} · max ${pc(r.conviction?.max_weight)}</div></td>
<td style="white-space:normal;min-width:180px;font-size:11px">${(r.holders || []).slice(0, 4).map((h) => `${esc(h.name)} <b>${pc(h.weight)}</b>${h.change === 'nouvelle' ? ' <span class="green">nouv.</span>' : h.change === 'renforcée' ? ' <span class="green">↑</span>' : h.change === 'allégée' ? ' <span class="amber">↓</span>' : ''}`).join('<br>') || '<span class="muted">aucun à ≥ 1 %</span>'}${(r.holders || []).length > 4 ? `<br><span class="muted">+${r.holders.length - 4} autres</span>` : ''}</td>
<td class="green">${r.bull_imp || 0} imp. · ${r.bull_sig || 0} sig.</td><td class="red">${r.bear_imp || 0} imp. · ${r.bear_sig || 0} sig.</td>
<td><b class="${r.net > 0 ? 'green' : r.net < 0 ? 'red' : 'muted'}">${r.net > 0 ? '+' : ''}${r.net}</b></td>
<td class="${r.rd[1]}" style="white-space:normal;min-width:160px;font-size:12px">${esc(r.rd[0])}</td>
<td style="white-space:normal;min-width:260px;font-size:12px">${r.top ? `${nBadge(r.top)}<div><a href="${safeUrl(r.top.url)}" target="_blank" rel="noopener noreferrer">${esc(r.top.headline)}</a></div><div class="feedmeta">${esc(r.top.rationale || '')} · ${date(r.top.published_at)}</div>` : '<span class="muted">rien de significatif</span>'}</td></tr>`).join('')}</tbody></table></div></div>
<div class="card" style="margin-top:14px"><div class="sectionhead"><h3>Méthode et limites</h3><span class="tag amberbg">INTERPRÉTATION</span></div>
<div class="feeditem"><b>FAIT</b> : les positions viennent des 13F déposés à la SEC (dernier trimestre publié, jusqu’à 45 jours de retard). Le poids est la part de la position dans les actions déclarées du gérant. ${esc(CONV_RULE)}</div>
<div class="feeditem"><b>INTERPRÉTATION</b> : ${esc(b.method)} Le solde additionne +3 / −3 pour une information importante, +1 / −1 pour une significative, 0 sinon. La colonne « Lecture » applique une règle fixe à ce solde et à la conviction : c’est une invitation à lire, pas une conclusion.</div>
<div class="feeditem"><b>Limites connues</b> : le modèle ne voit que le titre et le résumé, pas l’article ; il ne connaît pas les attentes du marché (une « bonne » publication peut décevoir) ; une même information reprise par plusieurs médias compte plusieurs fois ; les 13F ne montrent ni les ventes à découvert ni les couvertures.</div></div>`;
  }
  function bindSignals() {
    $('sigDays').addEventListener('change', (e) => { sg.days = Number(e.target.value); renderSignals(); });
    $('sigSort').addEventListener('change', (e) => { sg.sort = e.target.value; if (sigData) drawSignals(); });
    $('sigSearch').addEventListener('input', (e) => { sg.q = e.target.value; if (sigData) drawSignals(); });
    $('sigBody').addEventListener('click', (e) => { const g = e.target.closest('g[data-ticker]'); if (g) window.openStock(g.dataset.ticker); });
  }


  /* ---------- Centre névralgique ---------- */
  const HUB = [
    { v: 'overview', ico: '◫', l: 'Vue d’ensemble', sub: 'le desk en un coup d’œil', c: '#FFD866', lobe: 'EXPLORER' },
    { v: 'investors', ico: '◉', l: 'Gérants', sub: 'portefeuilles 13F', c: '#FFD866', lobe: 'EXPLORER' },
    { v: 'smart', ico: '⌁', l: 'Smart money', sub: 'convergences', c: '#FFD866', lobe: 'EXPLORER' },
    { v: 'stocks', ico: '◆', l: 'Screener', sub: 'tri long terme', c: '#7FB6FF', lobe: 'ANALYSER' },
    { v: 'stock', ico: '◇', l: 'Fiche action', sub: 'fondamentaux SEC', c: '#7FB6FF', lobe: 'ANALYSER' },
    { v: 'compare', ico: '⇄', l: 'Comparer', sub: '2 à 4 actions', c: '#7FB6FF', lobe: 'ANALYSER' },
    { v: 'feed', ico: '✦', l: 'Actualités', sub: 'résultats et news', c: '#4FD6A0', lobe: 'SUIVRE' },
    { v: 'signals', ico: '◈', l: 'News × conviction', sub: 'bullish / bearish', c: '#4FD6A0', lobe: 'SUIVRE' },
    { v: 'dataengine', ico: '⌘', l: 'Data engine', sub: 'sources et fraîcheur', c: '#A2AEC3', lobe: 'SYSTÈME' },
  ];
  const SYN = [['investors', 'smart'], ['smart', 'stocks'], ['stocks', 'stock'], ['stock', 'compare'], ['feed', 'signals'], ['signals', 'smart'], ['signals', 'stock'], ['overview', 'investors'], ['dataengine', 'overview'], ['feed', 'stock'], ['compare', 'stocks']];
  const hubStats = {};
  let hubLoading = false;
  // Cerveau vu de profil (avant à gauche). Les sections sont placées sur les aires correspondantes.
  const BRAIN = {
    cortex: 'M262 440 C215 380 220 260 300 200 C370 140 480 105 600 108 C730 110 860 150 935 230 C990 290 1000 380 960 440 C935 475 890 488 850 480 C800 470 760 478 720 500 C660 535 560 545 490 520 C445 505 425 475 430 450 C400 470 330 480 262 440 Z',
    cerebellum: 'M752 486 C800 462 930 456 970 484 C998 530 962 592 880 598 C800 602 752 562 752 486 Z',
    stem: 'M716 480 C730 540 728 590 708 640 C718 656 746 662 762 650 C772 600 786 548 806 480 Z',
    sylvian: 'M440 452 C520 410 600 392 690 350',
    central: 'M646 110 C632 170 650 200 628 250 C610 292 626 320 600 372',
    pos: { overview: [452, 196], investors: [720, 176], smart: [858, 268], stocks: [318, 322], compare: [420, 386], stock: [918, 392], feed: [560, 470], signals: [700, 410], dataengine: [862, 532] },
  };
  // Silhouette « icône » : contour lissé avec des bosses régulières (circonvolutions) et des sillons
  // qui partent des creux vers l'intérieur. Calculée une fois.
  let brainShape = null;
  function shape() {
    if (brainShape) return brainShape;
    const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), el = document.createElementNS(NS, 'path');
    svg.style.cssText = 'position:absolute;width:0;height:0;visibility:hidden'; el.setAttribute('d', BRAIN.cortex); svg.appendChild(el); document.body.appendChild(svg);
    const L = el.getTotalLength(), N = 420, pts = [];
    for (let i = 0; i < N; i++) { const p = el.getPointAtLength((i / N) * L), q = el.getPointAtLength(((i + 1) / N) * L); pts.push({ x: p.x, y: p.y, tx: q.x - p.x, ty: q.y - p.y }); }
    svg.remove();
    const A = 0.0, B = 0.70, BUMPS = 15, amp = 13; // bosses sur l'avant, le dessus et l'arrière
    const out = [], valleys = [];
    pts.forEach((p, i) => {
      const f = i / N, n = Math.hypot(p.tx, p.ty) || 1, nx = p.ty / n, ny = -p.tx / n; // normale extérieure (sens horaire)
      let off = 0;
      if (f > A && f < B) { const u = (f - A) / (B - A), w = Math.sin(Math.PI * u) ** 0.35; off = amp * w * (Math.abs(Math.sin(Math.PI * u * BUMPS)) - 0.5); }
      else if (f >= 0.76 && f < 0.93) { const u = (f - 0.76) / 0.17; off = 6 * Math.sin(Math.PI * u) * (Math.abs(Math.sin(Math.PI * u * 4)) - 0.5); }
      out.push([p.x + nx * off, p.y + ny * off]);
      if (f > A + 0.04 && f < B - 0.03) { const u = (f - A) / (B - A), k = u * BUMPS; if (Math.abs(k - Math.round(k)) < 0.5 / N * BUMPS / (B - A) * 1.01) valleys.push({ x: p.x + nx * off, y: p.y + ny * off, nx: -nx, ny: -ny, tx: p.tx / n, ty: p.ty / n }); }
    });
    const outline = 'M' + out.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L') + 'Z';
    let sd = 3; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    const sulci = valleys.map((v, i) => { const len = 38 + rnd() * 34, curl = (i % 2 ? 1 : -1) * (14 + rnd() * 12);
      const ex = v.x + v.nx * len + v.tx * curl, ey = v.y + v.ny * len + v.ty * curl, cx = v.x + v.nx * len * 0.6, cy = v.y + v.ny * len * 0.6;
      return `M${v.x.toFixed(1)} ${v.y.toFixed(1)}Q${cx.toFixed(1)} ${cy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`; }).join('');
    return (brainShape = { outline, sulci });
  }
  // Rendu lumineux du cerveau, peint une seule fois dans un canevas puis affiché comme image fixe :
  // la lueur ne coûte rien ensuite, seuls les influx (SVG) bougent.
  const VB = { x: 160, y: 84, w: 1060, h: 600 };
  let brainImg = null;
  function brainImage() {
    if (brainImg) return brainImg;
    const SH = shape(), K = 2, cv = document.createElement('canvas'); cv.width = VB.w * K; cv.height = VB.h * K;
    const c = cv.getContext('2d'); c.setTransform(K, 0, 0, K, -VB.x * K, -VB.y * K);
    const cortex = new Path2D(SH.outline), cereb = new Path2D(BRAIN.cerebellum), stem = new Path2D(BRAIN.stem);
    const glow = (blur, col) => { c.shadowBlur = blur * K; c.shadowColor = col; };
    const body = (path, a) => { const g = c.createRadialGradient(560, 300, 40, 600, 360, 520); g.addColorStop(0, `rgba(30,120,240,${0.42 * a})`); g.addColorStop(0.6, `rgba(12,55,150,${0.38 * a})`); g.addColorStop(1, `rgba(6,24,80,${0.45 * a})`);
      glow(0, 'transparent'); c.fillStyle = '#04102A'; c.fill(path); c.fillStyle = g; c.fill(path); };
    const edge = (path) => { glow(26, 'rgba(60,190,255,.9)'); c.strokeStyle = 'rgba(120,220,255,.9)'; c.lineWidth = 2.2; c.stroke(path); glow(6, 'rgba(160,235,255,1)'); c.strokeStyle = 'rgba(210,245,255,.9)'; c.lineWidth = 1; c.stroke(path); };
    const lines = (d, clip) => { c.save(); c.clip(clip); const p = new Path2D(d); c.lineCap = 'round'; c.lineJoin = 'round';
      glow(12, 'rgba(50,170,255,.95)'); c.strokeStyle = 'rgba(60,170,255,.55)'; c.lineWidth = 3.2; c.stroke(p);
      glow(4, 'rgba(170,240,255,1)'); c.strokeStyle = 'rgba(185,240,255,.9)'; c.lineWidth = 1.2; c.stroke(p); c.restore(); };
    body(stem, 0.8); edge(stem);
    body(cereb, 0.9); lines(Array.from({ length: 13 }, (_, i) => `M745 ${494 + i * 8} Q${800 + i * 2} ${468 + i * 8} 860 ${464 + i * 9} T995 ${496 + i * 6}`).join(''), cereb); edge(cereb);
    body(cortex, 1); lines(gyri(SH.outline), cortex); lines(BRAIN.sylvian + 'M646 110 C632 170 650 200 628 250 C610 292 626 320 600 372', cortex); edge(cortex);
    return (brainImg = cv.toDataURL('image/png'));
  }
  // Sillons : lignes de courant qui suivent la courbure du crâne, avec méandres, espacées régulièrement.
  function gyri(outline) {
    const ctx = document.createElement('canvas').getContext('2d'), cortex = new Path2D(outline), inside = (x, y) => ctx.isPointInPath(cortex, x, y);
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const h = (x, y) => { const t = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return t - Math.floor(t); }, sm = (t) => t * t * (3 - 2 * t);
    const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), fx = sm(x - i), fy = sm(y - j), a = h(i, j), b = h(i + 1, j), cc = h(i, j + 1), d = h(i + 1, j + 1); return (a + (b - a) * fx + (cc - a) * fy + (a - b - cc + d) * fx * fy) * 2 - 1; };
    const CX = 620, CY = 760, CELL = 7, occ = new Map();
    const free = (x, y, own) => { const i = Math.floor(x / CELL), j = Math.floor(y / CELL); for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { const o = occ.get(`${i + di},${j + dj}`); if (o !== undefined && o !== own) return false; } return true; };
    const dir = (x, y, t, ph) => Math.atan2(y - CY, (x - CX) * 0.9) + Math.PI / 2 + 1.0 * noise(x / 80, y / 80) + 0.75 * Math.sin(t / 6 + ph);
    const seeds = []; for (let y = 100; y < 560; y += 11) for (let x = 140; x < 1010; x += 11) seeds.push([x + rnd() * 9, y + rnd() * 9]);
    seeds.sort(() => rnd() - 0.5);
    const out = [];
    seeds.forEach(([sx, sy], id) => {
      if (!inside(sx, sy) || !free(sx, sy, -1)) return;
      const ph = rnd() * 6.28, max = 18 + rnd() * 36, pts = [[sx, sy]];
      for (const sg of [1, -1]) { let x = sx, y = sy; for (let t = 1; t < max; t++) { const a = dir(x, y, t * sg, ph) + (sg < 0 ? Math.PI : 0), nx = x + 3 * Math.cos(a), ny = y + 3 * Math.sin(a); if (!inside(nx, ny) || !free(nx, ny, id)) break; x = nx; y = ny; sg > 0 ? pts.push([x, y]) : pts.unshift([x, y]); } }
      if (pts.length < 7) return;
      pts.forEach(([x, y]) => occ.set(`${Math.floor(x / CELL)},${Math.floor(y / CELL)}`, id));
      out.push('M' + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L'));
    });
    return out.join('');
  }
  function hubSvg() {
    const P = BRAIN.pos, pt = (v) => ({ x: P[v][0], y: P[v][1] });
    const curve = (a, b, bend) => { const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, dx = b.x - a.x, dy = b.y - a.y; return `M${a.x},${a.y} Q${mx - dy * bend},${my + dx * bend} ${b.x},${b.y}`; };
    const links = [...SYN, ['overview', 'stocks'], ['investors', 'signals'], ['feed', 'compare'], ['smart', 'stock'], ['dataengine', 'stock'], ['overview', 'smart']];
    const paths = links.map(([a, b], i) => `<path id="hp${i}" class="hl syn" data-a="${a}" data-b="${b}" d="${curve(pt(a), pt(b), i % 2 ? 0.16 : -0.16)}"><animate attributeName="stroke-opacity" values=".18;.18;.9;.18" keyTimes="0;.7;.8;1" dur="${5 + (i * 1.7) % 6}s" begin="${(i * 0.9) % 5}s" repeatCount="indefinite"/></path>`).join('');
    const pulses = links.map((_, i) => `<circle r="2.6" class="pulse"><animateMotion dur="${2.6 + (i % 5) * 0.7}s" begin="-${(i * 0.53) % 3}s" repeatCount="indefinite" keyPoints="${i % 2 ? '1;0' : '0;1'}" keyTimes="0;1" calcMode="linear"><mpath href="#hp${i}"/></animateMotion></circle>`).join('');
    // Constellation de fond (fixe).
    let sd = 5; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
    const stars = Array.from({ length: 70 }, () => ({ x: VB.x + rnd() * VB.w, y: VB.y + rnd() * VB.h, r: 1 + rnd() * 3.2 }));
    const web = stars.flatMap((a, i) => stars.slice(i + 1).filter((b) => Math.hypot(a.x - b.x, a.y - b.y) < 120).map((b) => `M${a.x.toFixed(0)} ${a.y.toFixed(0)}L${b.x.toFixed(0)} ${b.y.toFixed(0)}`)).join('');
    const nodes = HUB.map((n) => { const p = pt(n.v), st = hubStats[n.v], left = p.x < 600, tx = left ? -22 : 22, anchor = left ? 'end' : 'start';
      return `<g class="hn" data-v="${n.v}" style="--c:${n.c}" transform="translate(${p.x},${p.y})" tabindex="0" role="link" aria-label="${esc(n.l)}">
<circle class="halo" r="46"/><circle r="15" fill="rgba(4,16,42,.55)" stroke="${n.c}" stroke-opacity=".7"/><circle class="disc" r="6.5"/>
<text class="lbl" x="${tx}" y="-2" style="text-anchor:${anchor}">${esc(n.l)}</text><text class="${st ? 'st' : 'sub'}" x="${tx}" y="16" style="text-anchor:${anchor}">${esc(st || n.sub)}</text></g>`; }).join('');
    return `<svg viewBox="${VB.x} ${VB.y} ${VB.w} ${VB.h}" role="navigation" aria-label="Sections du desk">
<defs><radialGradient id="hnGlow"><stop offset="0" stop-color="#9FE3FF" stop-opacity=".25"/><stop offset="1" stop-color="#9FE3FF" stop-opacity="0"/></radialGradient></defs>
<path d="${web}" stroke="rgba(130,140,255,.16)" stroke-width="1" fill="none"/>${stars.map((s) => `<circle cx="${s.x.toFixed(0)}" cy="${s.y.toFixed(0)}" r="${s.r.toFixed(1)}" fill="rgba(140,150,255,${(0.25 + s.r / 10).toFixed(2)})"/>`).join('')}
<image href="${brainImage()}" x="${VB.x}" y="${VB.y}" width="${VB.w}" height="${VB.h}"/>
${paths}${pulses}${nodes}</svg>`;
  }
  function drawHub() {
    const box = $('hubMap'); box.innerHTML = hubSvg();
    box.querySelectorAll('.hn').forEach((g) => {
      const v = g.dataset.v, lit = (on) => box.querySelectorAll(`.hl[data-a="${v}"],.hl[data-b="${v}"]`).forEach((l) => l.classList.toggle('lit', on));
      g.addEventListener('mouseenter', () => lit(true)); g.addEventListener('mouseleave', () => lit(false));
      g.addEventListener('click', () => openView(v));
      g.addEventListener('keydown', (e) => { if (e.key === 'Enter') openView(v); });
    });
  }
  async function renderHub() {
    drawHub();
    if (hubLoading) return; hubLoading = true;
    const fmtN = (n) => new Intl.NumberFormat('fr-FR').format(n);
    const jobs = [
      loadUniverse().then((u) => { hubStats.stocks = `${u.count} actions notées`; hubStats.overview = `${u.rows.filter((r) => (r.conviction?.holders_n || 0) >= 3).length} convergences ≥ 3 gérants`; }),
      api('/api/v1/investors').then((b) => { const n = (b.investors || []).filter((i) => i.in_universe).length; hubStats.investors = `${n} gérants suivis`; }),
      api('/api/v1/signals?days=7').then((b) => { if (!b.market_data) return; const alert = b.rows.filter((r) => { const net = 3 * (r.bear_imp || 0) + (r.bear_sig || 0); return net >= 3 && convLevel(r.conviction) === 'forte'; }).length; hubStats.signals = `${alert} conviction(s) sous pression · 7 j`; hubStats.feed = `${fmtN(b.coverage?.total || 0)} news sur 7 jours`; }),
      api('/api/v1/data-status').then((b) => { hubStats.dataengine = `${b.connected_sources} source${b.connected_sources > 1 ? 's' : ''} connectée${b.connected_sources > 1 ? 's' : ''}`; }),
    ].map((p) => p.catch(() => null));
    await Promise.all(jobs);
    hubLoading = false;
    // Mise à jour des chiffres sur place : redessiner tout le centre provoquait un flash.
    document.querySelectorAll('#hubMap .hn').forEach((g) => { const st = hubStats[g.dataset.v], t = g.querySelector('text.st, text.sub'); if (st && t) { t.textContent = st; t.setAttribute('class', 'st'); } });
  }
  $('hubOrb').addEventListener('click', () => openView('hub'));

  /* ---------- Recherche globale + KPI ---------- */
  function bindSearch() {
    const inp = $('globalSearch'), list = $('globalList');
    inp.addEventListener('focus', () => loadUniverse().then(() => { list.innerHTML = U.rows.map((r) => `<option value="${esc(r.ticker)}">${esc(r.name)}</option>`).join(''); }).catch(() => {}));
    const go = () => { const v = inp.value.trim().toUpperCase().replace(/[./]/g, '-'); if (!v) return; const hit = U?.rows.find((r) => r.ticker === v) || U?.rows.find((r) => r.ticker.startsWith(v)) || U?.rows.find((r) => r.name.toUpperCase().includes(v)); window.openStock(hit ? hit.ticker : v); inp.value = ''; };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { if (!U) loadUniverse().then(go, go); else go(); } });
    inp.addEventListener('change', () => { if (U?.rows.some((r) => r.ticker === inp.value.trim().toUpperCase())) go(); });
  }
  function init() {
    bindStocks(); bindCompare(); bindFeed(); bindSignals(); bindSearch();
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); $('globalSearch').focus(); $('globalSearch').select(); }
      if (e.key === 'Escape') closeDrawer();
    });
    $('drawerShade')?.addEventListener('click', closeDrawer);
    document.querySelector('#drawer .close')?.addEventListener('click', closeDrawer);
    $('stkView')?.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-mode]'); if (!b) return;
      $('stkView').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      $('stkScatterCard').style.display = b.dataset.mode === 'table' ? 'none' : '';
    });
    route();
    loadUniverse().then((b) => {
      const k = $('kpiStocks'); if (k) { k.textContent = b.count; $('kpiStocksMeta').textContent = 'Détenues à ≥ 1 % par au moins un gérant'; }
      const top = $('ovTop');
      if (top) { top.className = 'tiles'; top.innerHTML = b.rows.filter((r) => num(r.score)).sort((p, q) => q.score - p.score).slice(0, 12).map((r) => `<a class="tile" href="#" data-ticker="${esc(r.ticker)}"><div class="top">${L(r.ticker)}<div style="min-width:0"><div class="tk">${esc(r.ticker)}</div><div class="sub">${esc(r.name)}</div></div><span style="margin-left:auto">${C.ring(r.score, { size: 40, stroke: 4 })}</span></div><div class="sub">${(r.conviction?.holders_n || 0)} gérant(s) à ≥ 1 %</div><div class="sub">${r.is_financial ? 'ROE' : 'ROIC'} ${pc(r.is_financial ? r.metrics?.roe_avg_5y : r.metrics?.roic_avg_5y, 0)} · CA ${pc(r.metrics?.revenue_cagr_5y, 0)}/an</div></a>`).join(''); }
      const sec = $('ovSectors');
      if (sec) {
        const G = [
          ['Technologie', /semicond|computer|software|prepackaged|electronic|communications equip|data|instrument|measur|circuit|switchgear|x-ray/],
          ['Services & plateformes', /business services|management consult|equipment rental|engineering, account/],
          ['Finance & immobilier', /bank|insur|credit|financ|invest|broker|security|real estate|reit|patent|land subdiv/],
          ['Santé', /pharm|biolog|medical|health|surgical|diagnos|labor|drugs|nursing|outpatient/],
          ['Consommation', /retail|eating|apparel|garment|footwear|leather|beverage|soft drink|food|grocer|grain|agricult|soap|cigar|hotel|amusement|motor vehicle|motorcycle|toys|video tape|auto rental|educational|child day|furniture/],
          ['Énergie & matériaux', /oil|gas|petrol|coal|mining|ores|gold|electric|steel|chemic|aluminum|lumber|paint|paperboard|foundr|cement|millwood/],
          ['Industrie & construction', /rail|air|trucking|transport|machinery|aircraft|construction|contractor|builder|dwellings|engine|ship|waste|refuse|pumps|hardware/],
          ['Médias & télécoms', /cable|television|radio|telephone|newspaper|broadcast/],
        ];
        const grp = (r) => { const t = (r.sector || '').toLowerCase(); return (G.find(([, re]) => re.test(t)) || ['Autres'])[0]; };
        const agg = {}; for (const r of b.rows) { const n = r.conviction?.holders_n || 0; if (n) agg[grp(r)] = (agg[grp(r)] || 0) + n; }
        sec.className = ''; sec.innerHTML = C.donut(Object.entries(agg).sort((p, q) => q[1] - p[1]).map(([l, v]) => ({ l, v })), { fmt: (v) => v + ' lignes', center: Object.values(agg).reduce((p, q) => p + q, 0) });
      }
      const mv = $('ovMoves');
      if (mv) {
        const net = b.rows.map((r) => { const c = r.conviction || {}; return { l: r.ticker + ' · ' + r.name, ticker: r.ticker, v: (c.new_n || 0) + (c.added_n || 0) - (c.reduced_n || 0) - (c.exited_n || 0) }; }).filter((d) => d.v);
        net.sort((p, q) => q.v - p.v);
        mv.className = ''; mv.innerHTML = C.diverging([...net.slice(0, 6), ...net.slice(-4).reverse().filter((d) => d.v < 0).reverse()]);
      }
      document.dispatchEvent(new Event('desk:universe'));
    }).catch(() => {});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
