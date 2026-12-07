# Applique les correctifs de l'incrément 1 au prototype copié dans public/index.html.
# Chaque remplacement doit trouver exactement une occurrence, sinon le script échoue.
import sys
p = sys.argv[1]
s = open(p, encoding="utf-8").read()

def rep(old, new, count=1):
    global s
    n = s.count(old)
    if n != count:
        raise SystemExit(f"Occurrences={n} (attendu {count}) pour : {old[:90]!r}")
    s = s.replace(old, new)

# 1. CSS : classe redbg manquante + bloc API
rep(".tag.amberbg{color:var(--amber);background:#332b1c}",
    ".tag.amberbg{color:var(--amber);background:#332b1c}.tag.redbg{color:var(--red);background:#341c1f}")

# 2. En-tête : date réelle + état API réel
rep('<span class="pill">06 DEC 2026</span><span class="pill status" id="modeStatus">● MODE IMPORT LOCAL</span>',
    '<span class="pill" id="todayPill">—</span><span class="pill status" id="apiStatus" title="État de /api/v1/health">● API : vérification…</span><span class="pill status" id="modeStatus">● MODE IMPORT LOCAL</span>')

# 3. Bandeau de transparence à jour
rep("aucun portefeuille réel n’est préchargé. La version 0.2 ajoute un import local des fichiers officiels SEC 13F (TSV), un rapprochement des déclarants et un premier moteur de convergence. Les cours et fondamentaux ne sont pas encore connectés.",
    "aucun portefeuille réel n’est préchargé. Version 0.7 : un backend (API + base D1) est en place mais <b>aucun connecteur de données n’est encore actif</b> — l’état réel des sources est affiché dans Data engine. Les imports SEC, cours et fiches de cette page restent locaux à ce navigateur. Les cours et fondamentaux ne sont pas connectés.")

# 4. KPI Overview investisseurs : alimenté par l'API
rep('<div class="klabel">INVESTISSEURS SUIVIS</div><div class="kvalue">30</div><div class="kmeta">5 styles d\'investissement</div>',
    '<div class="klabel">INVESTISSEURS SUIVIS</div><div class="kvalue" id="kpiInvestors">—</div><div class="kmeta" id="kpiInvestorsMeta">Référentiel serveur non chargé</div>')

# 5. Bouton non fonctionnel : désactivé explicitement
rep('<button class="btn" onclick="alert(\'La création de fiches sera activée dans une prochaine version.\')">+ Nouvelle fiche</button>',
    '<button class="btn" disabled title="Prévu à l’incrément 6 (registre en base)">+ Nouvelle fiche — non disponible</button>')

# 6. Data engine : carte d'état backend en direct
rep('<div class="card wide"><div class="sectionhead"><h3>Data Control Center</h3>',
    '<div class="card wide"><div class="sectionhead"><h3>Backend — état des sources (en direct)</h3><span class="tag" id="backendTag">/api/v1/data-status</span></div><div id="backendStatus" class="empty">Chargement de l’état serveur…</div></div>\n<div class="card wide"><div class="sectionhead"><h3>Data Control Center</h3>')
rep('<div class="feedmeta">Aucun backend/API configuré dans cette version</div>',
    '<div class="feedmeta" id="connectedMeta">Selon /api/v1/data-status</div>')

# 7. Référentiel investisseurs aligné sur docs/INVESTOR_UNIVERSE_FR.md, identifiants stables
start = s.index("const investors=[")
end = s.index("];", start) + 2
s = s[:start] + """// Référentiel aligné sur docs/INVESTOR_UNIVERSE_FR.md et sur la migration D1 0002 (mêmes identifiants).
const investors=[
['berkshire-hathaway','Warren Buffett','Berkshire Hathaway','Value investing'],['pabrai-investment-funds','Mohnish Pabrai','Pabrai Investment Funds','Value investing'],['himalaya-capital','Li Lu','Himalaya Capital','Value investing'],['abrams-capital','David Abrams','Abrams Capital','Value investing'],['greenlight-capital','David Einhorn','Greenlight Capital','Value investing'],['fairholme-capital','Bruce Berkowitz','Fairholme Capital Management','Value investing'],
['pershing-square','Bill Ackman','Pershing Square Capital Management','Activist'],['icahn','Carl Icahn','Icahn Enterprises / Icahn Capital','Activist'],['third-point','Daniel Loeb','Third Point','Activist'],['trian','Nelson Peltz','Trian Fund Management','Activist'],['valueact','ValueAct','ValueAct Capital','Activist'],['starboard-value','Jeff Smith','Starboard Value','Activist'],
['tiger-global','Chase Coleman','Tiger Global Management','Growth'],['coatue','Philippe Laffont','Coatue Management','Growth'],['lone-pine','Stephen Mandel / équipe','Lone Pine Capital','Growth'],['tci','Chris Hohn','TCI Fund Management','Growth'],['viking-global','Andreas Halvorsen','Viking Global Investors','Growth'],['maverick-capital','Lee Ainslie','Maverick Capital','Growth'],
['duquesne-family-office','Stanley Druckenmiller','Duquesne Family Office','Macro / Global'],['bridgewater','Ray Dalio / équipe','Bridgewater Associates','Macro / Global'],['appaloosa','David Tepper','Appaloosa Management','Macro / Global'],['tudor','Paul Tudor Jones','Tudor Investment Corporation','Macro / Global'],['caxton','Andrew Law / équipe','Caxton Associates','Macro / Global'],['brevan-howard','Équipe de gestion','Brevan Howard','Macro / Global'],
['scion','Michael Burry','Scion Asset Management','Contrarian / Deep Value'],['baupost','Seth Klarman','Baupost Group','Contrarian / Deep Value'],['oaktree','Howard Marks / équipe','Oaktree Capital Management','Contrarian / Deep Value'],['southeastern','Mason Hawkins','Southeastern Asset Management','Contrarian / Deep Value'],['harris-associates','Équipe Oakmark','Harris Associates','Contrarian / Deep Value'],['third-avenue','Équipe','Third Avenue Management','Contrarian / Deep Value']];
const invById=new Map(investors.map(v=>[v[0],v]));
const invLabel=id=>{const v=invById.get(id);return v?v[1]+' — '+v[2]:null};""" + s[end:]

# Ancienne table de mappings indexée par position : invalidée (la liste a changé)
rep("let deskState=loadState();",
    "let deskState=loadState();let mappingsReset=false;for(const [k,v] of Object.entries(deskState.mappings||{})){if(typeof v!=='string'||!invById.has(v)){delete deskState.mappings[k];mappingsReset=true}}")
rep("function saveState(){localStorage.setItem(STORE_KEY,JSON.stringify(deskState));}",
    "function saveState(){try{localStorage.setItem(STORE_KEY,JSON.stringify(deskState));return true}catch(e){alert('Sauvegarde locale impossible ('+e.name+') : stockage du navigateur plein ou bloqué. Exporte une sauvegarde JSON.');return false}}")

# 8. Unités 13F : dollars depuis le 2023-01-03, milliers avant ; jamais de zéro silencieux
rep("function money(v){const n=Number(v||0);return Number.isFinite(n)?n*1000:0}",
    "// Form 13F amendé (SEC Release 34-95148) : valeurs au dollar près pour les dépôts à partir du 2023-01-03, en milliers avant.\n"
    "const UNIT_SWITCH=Date.UTC(2023,0,3);\n"
    "function money(v,filingDate){if(v===undefined||v===null||String(v).trim()==='')return NaN;const n=Number(v);if(!Number.isFinite(n))return NaN;return secDate(filingDate)>=UNIT_SWITCH?n:n*1000}\n"
    "function addMoney(o,v){if(Number.isFinite(v))o.value+=v;else o.incomplete=true}")

# 9. Mappings par identifiant ; échappement
rep("""<td>${esc(f.name)}</td><td>${f.cik}</td><td>${esc(f.period)}</td><td>${f.type}</td><td><select data-cik="${f.cik}" class="mapSelect"><option value="">Ne pas suivre</option>${investors.map((v,j)=>`<option value="${j}" ${deskState.mappings[f.cik]===j?'selected':''}>${esc(v[0])} — ${esc(v[1])}</option>`).join('')}</select></td>""",
    """<td>${esc(f.name)}</td><td>${esc(f.cik)}</td><td>${esc(f.period)}</td><td>${esc(f.type)}</td><td><select data-cik="${esc(f.cik)}" class="mapSelect"><option value="">Ne pas suivre</option>${investors.map(v=>`<option value="${esc(v[0])}" ${deskState.mappings[f.cik]===v[0]?'selected':''}>${esc(v[1])} — ${esc(v[2])}</option>`).join('')}</select></td>""")
# Dernière période réelle par CIK
rep("unique.forEach(f=>{const k=f.cik+'|'+f.period;if(!byName.has(f.cik))byName.set(f.cik,f)})",
    "unique.forEach(f=>{const cur=byName.get(f.cik);if(!cur||String(f.period)>String(cur.period))byName.set(f.cik,f)})")
rep("if(x.value!=='')maps[x.dataset.cik]=Number(x.value);else delete maps[x.dataset.cik]",
    "if(x.value!=='')maps[x.dataset.cik]=x.value;else delete maps[x.dataset.cik]")
rep("investor:investors[maps[(r.sub.CIK||'').padStart(10,'0')]]?.[0]",
    "investor:invLabel(maps[(r.sub.CIK||'').padStart(10,'0')])")

# 10. Agrégation : PUTCALL et type SH/PRN dans la clé ; valeur incomplète signalée
rep("k=r.investor+'|'+period+'|'+(i.CUSIP||'')+'|'+(i.TITLEOFCLASS||'');if(!byInvestorPeriod.has(k))byInvestorPeriod.set(k,{investor:r.investor,period,cusip:i.CUSIP||'',issuer:i.NAMEOFISSUER||'',className:i.TITLEOFCLASS||'',value:0,shares:0,accession:r.sub.ACCESSION_NUMBER,filingDate:r.sub.FILING_DATE});const x=byInvestorPeriod.get(k);x.value+=money(i.VALUE);",
    "k=r.investor+'|'+period+'|'+(i.CUSIP||'')+'|'+(i.TITLEOFCLASS||'')+'|'+(i.PUTCALL||'')+'|'+(i.SSHPRNAMTTYPE||'');if(!byInvestorPeriod.has(k))byInvestorPeriod.set(k,{investor:r.investor,period,cusip:i.CUSIP||'',issuer:i.NAMEOFISSUER||'',className:i.TITLEOFCLASS||'',putCall:i.PUTCALL||'',shareType:i.SSHPRNAMTTYPE||'',value:0,shares:0,accession:r.sub.ACCESSION_NUMBER,filingDate:r.sub.FILING_DATE});const x=byInvestorPeriod.get(k);addMoney(x,money(i.VALUE,r.sub.FILING_DATE));")
rep("Valeurs en milliers USD converties en USD.",
    "Unités : USD pour les dépôts depuis le 03/01/2023, milliers USD convertis avant cette date (règle SEC). Lignes à valeur illisible signalées « incomplet », jamais comptées à zéro.")
rep("snapshotRows.forEach(r=>byKey.set(r.investor+'|'+r.cusip+'|'+r.className,r))",
    "snapshotRows.forEach(r=>byKey.set(r.investor+'|'+r.cusip+'|'+r.className+'|'+(r.putCall||'')+'|'+(r.shareType||''),r))")
rep("(prior?.rows||[]).map(r=>[r.investor+'|'+r.cusip+'|'+r.className,r])",
    "(prior?.rows||[]).filter(r=>!snapshotRows.some(n=>n.investor===r.investor)).map(r=>[r.investor+'|'+r.cusip+'|'+r.className+'|'+(r.putCall||'')+'|'+(r.shareType||''),r])")
rep("deskState.snapshots.sort((a,b)=>a.period.localeCompare(b.period));saveState();",
    "deskState.snapshots.sort((a,b)=>a.period.localeCompare(b.period));if(!saveState())return;")

# 11. Smart Money : dernière période par investisseur, options exclues
rep("const rows=secMapped.length?secMapped.map(r=>({investor:r.investor,info:r.info})):[];const groups=new Map();rows.forEach(r=>{const i=r.info,k=(i.CUSIP||'')+'|'+(i.TITLEOFCLASS||'');",
    "const lastP=new Map();secMapped.forEach(r=>{const p=r.sub.PERIODOFREPORT||'';if(!lastP.has(r.investor)||p>lastP.get(r.investor))lastP.set(r.investor,p)});const rows=secMapped.filter(r=>(r.sub.PERIODOFREPORT||'')===lastP.get(r.investor)&&!(r.info.PUTCALL||'').trim()).map(r=>({investor:r.investor,info:r.info,filingDate:r.sub.FILING_DATE}));const periods=[...new Set(lastP.values())].sort();const groups=new Map();rows.forEach(r=>{const i=r.info,k=(i.CUSIP||'')+'|'+(i.TITLEOFCLASS||'')+'|'+(i.SSHPRNAMTTYPE||'');")
rep("g.holders.set(r.investor,(g.holders.get(r.investor)||0)+money(i.VALUE));g.value+=money(i.VALUE)",
    "const mv=money(i.VALUE,r.filingDate);g.holders.set(r.investor,(g.holders.get(r.investor)||0)+(Number.isFinite(mv)?mv:0));addMoney(g,mv)")
rep("<td>$${Math.round(g.value).toLocaleString('en-US')}</td>",
    "<td>$${Math.round(g.value).toLocaleString('en-US')}${g.incomplete?' <span class=\"tag amberbg\">incomplet</span>':''}</td>")
rep("${out.length} titres correspondants · agrégation des valeurs déclarées en USD.",
    "${out.length} titres correspondants · dernière période déclarée par investisseur (${periods.map(esc).join(', ')}) · options (PUT/CALL) exclues · agrégation des valeurs déclarées en USD.${periods.length>1?' <span class=\"amber\">Attention : les investisseurs ne sont pas tous sur la même période.</span>':''}")

# 12. Variations : clé enrichie
rep("const key=r=>r.investor+'|'+r.cusip+'|'+r.className;",
    "const key=r=>r.investor+'|'+r.cusip+'|'+r.className+'|'+(r.putCall||'')+'|'+(r.shareType||'');")

# 13. Grille investisseurs échappée, nouveaux indices
rep("investors.filter(x=>(c==='all'||x[2]===c)&&x.join(' ').toLowerCase().includes(q)).map(x=>`<div class=\"card investor\"><span class=\"tag type\">${x[2]}</span><strong>${x[0]}</strong><small>${x[1]}</small><div class=\"feedmeta\">Statut : suivi défini · positions non importées</div></div>`)",
    "investors.filter(x=>(c==='all'||x[3]===c)&&x.join(' ').toLowerCase().includes(q)).map(x=>`<div class=\"card investor\"><span class=\"tag type\">${esc(x[3])}</span><strong>${esc(x[2])}</strong><small>${esc(x[1])}</small><div class=\"feedmeta\">Statut : CIK non vérifié (needs_review)</div></div>`)")

# 14. Market : fenêtre explicite, perf 1 an honnête, dates ambiguës refusées
rep("let m=s.match(/^(\\d{1,2})[./-](\\d{1,2})[./-](\\d{4})$/);if(m)return `${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`;return s}",
    "let m=s.match(/^(\\d{1,2})[./-](\\d{1,2})[./-](\\d{4})$/);if(m){let a=+m[1],b=+m[2],d,mo;if(a>12&&b<=12){d=a;mo=b}else if(b>12&&a<=12){d=b;mo=a}else if(a===b){d=a;mo=b}else return '';return `${m[3]}-${String(mo).padStart(2,'0')}-${String(d).padStart(2,'0')}`}return /^\\d{4}-\\d{2}-\\d{2}$/.test(s)?s:''}")
rep("oneYear=rows.filter(x=>x.date>=new Date(new Date(latest.date).setFullYear(new Date(latest.date).getFullYear()-1)).toISOString().slice(0,10))[0]",
    "oneYearAgo=new Date(new Date(latest.date).setFullYear(new Date(latest.date).getFullYear()-1)).toISOString().slice(0,10),oneYear=rows[0].date<=oneYearAgo?rows.filter(x=>x.date>=oneYearAgo)[0]:null")
rep("return{rows,latest,high,low,drawdown:(latest.close/high-1)*100,return1y:oneYear?(latest.close/oneYear.close-1)*100:null}",
    "return{rows,latest,high,low,from:rows[0].date,drawdown:(latest.close/high-1)*100,return1y:oneYear?(latest.close/oneYear.close-1)*100:null}")
rep("<td>${st?fmt(st.drawdown,1)+' %':'—'}</td>",
    "<td>${st?fmt(st.drawdown,1)+' %<div class=\"feedmeta\">fenêtre '+esc(st.from)+' → '+esc(st.latest.date)+'</div>':'—'}</td>")
rep("<th>Écart au plus haut</th><th>Perf. 1 an</th>",
    "<th>Écart au plus haut (fenêtre importée)</th><th>Perf. 1 an</th>")
rep("<span class=\"green\">${added} observation(s) importée(s)</span> · ${skipped} ligne(s) ignorée(s)",
    "<span class=\"green\">${added} observation(s) importée(s)</span> · ${skipped} ligne(s) ignorée(s) (date ambiguë JJ/MM vs MM/JJ, ticker ou cours manquant)")

# 15. Branchement API : santé, état des sources, KPI
rep("renderDataQuality();\n",
    """renderDataQuality();
// --- Branchement backend (incrément 1) : lecture seule, aucune donnée inventée en cas d'échec ---
document.getElementById('todayPill').textContent=new Date().toLocaleDateString('fr-FR',{day:'2-digit',month:'short',year:'numeric'}).toUpperCase();
if(mappingsReset)showImport('La liste des investisseurs a été alignée sur le référentiel du projet : les anciennes associations CIK locales ont été réinitialisées. Réimporte les fichiers SEC pour les refaire.','notice');
async function getJSON(path){const r=await fetch(path,{headers:{accept:'application/json'}});const b=await r.json().catch(()=>null);return{ok:r.ok,status:r.status,body:b}}
const QLABEL={valid:['greenbg','valide'],warning:['amberbg','attention'],stale:['amberbg','périmée'],missing:['redbg','absente'],error:['redbg','erreur']};
async function loadBackend(){
 const api=document.getElementById('apiStatus'),box=document.getElementById('backendStatus');
 try{const h=await getJSON('/api/v1/health');api.textContent=h.ok?'● API OK · v'+(h.body?.version||'?'):'● API DÉGRADÉE ('+h.status+')';api.className='pill '+(h.ok?'green':'red')}
 catch(e){api.textContent='● API INJOIGNABLE';api.className='pill red';box.className='notice';box.textContent='API injoignable ('+e.message+'). Cette page fonctionne alors en mode local uniquement ; aucune donnée serveur n’est affichée.';return}
 try{const d=await getJSON('/api/v1/data-status');if(!d.ok)throw new Error(d.body?.error?.message||('HTTP '+d.status));const b=d.body;
  document.getElementById('connectedCount').textContent=b.connected_sources;document.getElementById('sourceCount').textContent=b.sources.length;document.getElementById('connectedMeta').textContent='Selon /api/v1/data-status · '+new Date(b.generated_at).toLocaleString('fr-FR');
  document.getElementById('kpiInvestors').textContent=b.investors.total;document.getElementById('kpiInvestorsMeta').textContent='CIK vérifiés : '+b.sec_filers.verified+' · '+(b.investors.by_tracking_status.needs_review||0)+' à vérifier';
  box.className='tablewrap';box.innerHTML=`<table><thead><tr><th>Source</th><th>Connexion</th><th>Qualité</th><th>Dernière tentative</th><th>Dernier succès</th><th>Période source</th><th>Délai de publication</th></tr></thead><tbody>${b.sources.map(s=>{const q=QLABEL[s.quality_status]||['','?'];return `<tr><td><b>${esc(s.name)}</b>${s.notes?'<div class="feedmeta">'+esc(s.notes)+'</div>':''}</td><td>${esc(s.connection_status)}</td><td><span class="tag ${q[0]}" title="${esc(s.reason)}">${q[1]}</span></td><td>${esc(s.last_attempt_at||'—')}</td><td>${esc(s.last_success_at||'—')}</td><td>${esc(s.source_period||'—')}</td><td>${esc(s.publication_lag||'—')}</td></tr>`}).join('')}</tbody></table><div class="feedmeta">Base serveur : ${b.investors.total} investisseurs au référentiel · ${b.sec_filers.verified} CIK vérifié(s) · ${b.filings.total} dépôt(s) · ${b.holdings.total} position(s). ${esc(b.notice)}</div>`}
 catch(e){box.className='notice';box.textContent='État des sources indisponible : '+e.message}
}
loadBackend();
""")

# 16. Mise en page : la colonne principale ne doit pas s'élargir au contenu ; libellés de version
rep(".main{padding:28px 34px 48px;", ".main{min-width:0;padding:28px 34px 48px;")
rep(".topright{display:flex;gap:10px;align-items:center}", ".topright{display:flex;gap:10px;align-items:center;flex-wrap:wrap;justify-content:flex-end}")
rep("BUILD 0.6 · DATA CONTROL CENTER<br>Import local des données SEC", "BUILD 0.8 · SEC 13F automatique<br>Collecte quotidienne")
rep("V0.6 · CONTRÔLE DES SOURCES", "V0.7 · CONTRÔLE DES SOURCES")
rep("Prototype v0.6 · Data Control Center ·", "v0.7 · API /api/v1 (health, data-status) ·")


rep("document.getElementById('investorSearch').addEventListener('input',renderInvestors);document.getElementById('categoryFilter').addEventListener('change',renderInvestors);",
    "document.getElementById('investorSearch').addEventListener('input',()=>renderInvestors());document.getElementById('categoryFilter').addEventListener('change',()=>renderInvestors());")
rep("document.getElementById('kpiInvestors').textContent=b.investors.total;document.getElementById('kpiInvestorsMeta').textContent='CIK vérifiés : '+b.sec_filers.verified+' · '+(b.investors.by_tracking_status.needs_review||0)+' à vérifier';", "")
rep(".mobilehead{display:none}", ".mobilehead{display:none}a{color:var(--blue)}a:visited{color:#a99cf0}")
# 17. Univers depuis l'API (/api/v1/investors) : grille, KPI, ajouts au mapping local
rep("['harris-associates','Équipe Oakmark','Harris Associates','Contrarian / Deep Value'],['third-avenue','Équipe','Third Avenue Management','Contrarian / Deep Value']];",
    "['harris-associates','Équipe Oakmark','Harris Associates','Contrarian / Deep Value'],['third-avenue','Équipe','Third Avenue Management','Contrarian / Deep Value'],\n['akre-capital','Chuck Akre / équipe','Akre Capital Management','Growth'],['gardner-russo-quinn','Tom Russo','Gardner Russo & Quinn','Value investing'],['markel-group','Tom Gayner','Markel Group','Value investing'],['fundsmith','Terry Smith','Fundsmith','Growth'],['ruane-cunniff','Équipe Sequoia','Ruane, Cunniff & Goldfarb','Value investing'],['semper-augustus','Chris Bloomstran','Semper Augustus Investments','Value investing'],['giverny-capital','François Rochon','Giverny Capital','Growth']];")
rep('<h3>Univers institutionnel — 30 investisseurs</h3><span class="hint">LISTE DE SUIVI · MAPPAGE APRÈS IMPORT</span>',
    '<h3>Univers institutionnel</h3><span class="hint" id="universeHint">LISTE DE SUIVI</span>')
rep("""loadBackend();
""", """loadBackend();
const FAMILY={value:'Value investing',activist:'Activist',growth:'Growth',macro_global:'Macro / Global',contrarian_deep_value:'Contrarian / Deep Value'};
let apiInvestors=null;
renderInvestors=function(){const grid=document.getElementById('investorGrid');if(!apiInvestors){grid.innerHTML='<div class="empty">Univers serveur indisponible.</div>';return}
 const q=(document.getElementById('investorSearch')?.value||'').toLowerCase(),c=document.getElementById('categoryFilter')?.value||'all';
 grid.innerHTML=apiInvestors.filter(x=>(c==='all'||FAMILY[x.strategy_family]===c)&&JSON.stringify([x.display_name,x.manager_name,x.sec_filers.map(f=>f.legal_name+' '+f.cik)]).toLowerCase().includes(q)).map(x=>{const p=x.sec_filers.find(f=>f.role==='primary'&&f.verification_status==='verified');
  return `<div class="card investor"><span class="tag type">${esc(FAMILY[x.strategy_family]||x.strategy_family)}</span><strong>${esc(x.display_name)}</strong><small>${esc(x.manager_name||'')}</small>${x.strategy_description?`<div class="feedmeta">${esc(x.strategy_description)}</div>`:''}<div class="feedmeta">${p?`<span class="tag greenbg">CIK vérifié</span> <a href="${esc(p.verification_source_url)}" target="_blank" rel="noopener">${esc(p.cik)}</a> · déclarant : ${esc(p.legal_name)}<br>${esc(p.notes||'')}`:'<span class="tag amberbg">CIK non vérifié</span>'}</div></div>`}).join('')};
(async()=>{try{const r=await getJSON('/api/v1/investors?include=all');if(!r.ok)throw new Error('HTTP '+r.status);const all=r.body.investors;apiInvestors=all.filter(x=>x.in_universe);
 const out=all.filter(x=>!x.in_universe);document.getElementById('universeHint').textContent=`${apiInvestors.length} SUIVIS · ${out.length} EXCLUS`;
 document.getElementById('kpiInvestors').textContent=apiInvestors.length;document.getElementById('kpiInvestorsMeta').textContent=`${apiInvestors.filter(x=>x.tracking_status==='verified').length} CIK vérifiés auprès de la SEC · ${out.length} exclus`;
 renderInvestors();if(out.length){const g=document.getElementById('investorGrid');g.insertAdjacentHTML('afterend',`<div class="feedmeta" style="margin-top:12px"><b>Exclus de l'univers :</b> ${out.map(x=>esc(x.display_name)+' — '+esc(x.universe_note||'')).join(' · ')}</div>`)}}
 catch(e){apiInvestors=null;renderInvestors()}})();
""")

# 18. Consultation automatique : portefeuille par gérant, Smart Money serveur, import manuel masqué
rep('<section class="view" id="investors"><div class="card wide"><div class="sectionhead"><h3>SEC Data Lab — import des déclarations 13F</h3>',
    '<section class="view" id="investors"><div class="card wide" id="secDataLab" style="display:none"><div class="sectionhead"><h3>SEC Data Lab — import des déclarations 13F</h3>')
rep('<div class="grid investorgrid" id="investorGrid"></div></div></section>',
    '<div class="feedmeta" style="margin-bottom:10px">Clique sur un gérant pour ouvrir son portefeuille 13F.</div><div class="grid investorgrid" id="investorGrid"></div></div>'
    '<div class="card wide" id="portfolioCard" style="display:none"><div class="sectionhead"><h3 id="pfTitle">Portefeuille</h3><select id="pfPeriod"></select></div><div id="pfBody" class="empty">Chargement…</div></div></section>')
rep(".investor{padding:14px}", ".investor{padding:14px;cursor:pointer}.investor:hover{border-color:#3a5060}.investor.sel{box-shadow:inset 0 0 0 1px var(--green)}")
rep("document.getElementById('smartSearch').addEventListener('input',renderSmart);document.getElementById('smartMin').addEventListener('change',renderSmart);",
    "document.getElementById('smartSearch').addEventListener('input',()=>renderSmart());document.getElementById('smartMin').addEventListener('change',()=>renderSmart(true));")
rep('<span class="tag amberbg">EN ATTENTE DES DONNÉES 13F</span>', '<span class="tag greenbg" id="smartTag">SEC 13F · COLLECTE AUTOMATIQUE</span>')
rep('<div id="smartResults" class="empty">Aucune convergence affichée : importe les fichiers SEC 13F et associe les déclarants aux investisseurs suivis.</div>',
    '<div id="smartResults" class="empty">Chargement des convergences…</div>')
rep('<div class="sectionhead" style="margin-top:22px"><h3>Variations trimestrielles</h3><span class="hint">COMPARAISON DES DEUX DERNIERS INSTANTANÉS DISPONIBLES</span></div><div id="changesResults" class="empty">Deux périodes doivent être importées pour calculer les variations.</div>',
    '<div class="feedmeta" style="margin-top:14px">Variations trimestrielles : ouvre le portefeuille d\'un gérant dans Investor tracker.</div><div id="changesResults" style="display:none"></div>')
rep('<div class="klabel">POSITIONS À ANALYSER</div><div class="kvalue">—</div><div class="kmeta">En attente des dépôts 13F</div>',
    '<div class="klabel">TITRES DÉTENUS (UNIVERS)</div><div class="kvalue" id="kpiTitles">—</div><div class="kmeta" id="kpiTitlesMeta">Dernière période 13F</div>')
rep('<div class="klabel">CONVERGENCES DÉTECTÉES</div><div class="kvalue">—</div><div class="kmeta">Calcul après import des positions</div>',
    '<div class="klabel">CONVERGENCES (≥ 3 GÉRANTS)</div><div class="kvalue" id="kpiConv">—</div><div class="kmeta" id="kpiConvMeta">Même période, hors options</div>')
rep("""(async()=>{try{const r=await getJSON('/api/v1/investors?include=all');""", r"""const fmtUsd=v=>v===null||v===undefined?'—':(Math.abs(v)>=1e9?(v/1e9).toLocaleString('fr-FR',{maximumFractionDigits:2})+' Md$':Math.abs(v)>=1e6?(v/1e6).toLocaleString('fr-FR',{maximumFractionDigits:1})+' M$':Math.round(v).toLocaleString('fr-FR')+' $');
const pct=(v,d=1)=>v===null||v===undefined?'—':(v*100).toLocaleString('fr-FR',{minimumFractionDigits:d,maximumFractionDigits:d})+' %';
const CHG={'nouvelle':'greenbg','renforcée':'greenbg','allégée':'amberbg','inchangée':'','absente du dépôt':'redbg'};
let pfInv=null;
async function loadPortfolio(id,period){pfInv=id;const card=document.getElementById('portfolioCard'),body=document.getElementById('pfBody');card.style.display='block';body.className='empty';body.textContent='Chargement…';
 document.querySelectorAll('#investorGrid .investor').forEach(c=>c.classList.toggle('sel',c.dataset.inv===id));
 try{const r=await getJSON('/api/v1/investors/'+encodeURIComponent(id)+'/portfolio'+(period?'?period='+period:''));if(!r.ok)throw new Error(r.body?.error?.message||'HTTP '+r.status);const b=r.body;
  document.getElementById('pfTitle').textContent='Portefeuille 13F — '+b.investor.display_name;
  const sel=document.getElementById('pfPeriod');sel.innerHTML=b.periods.map(p=>`<option value="${esc(p)}" ${p===b.period?'selected':''}>Période ${esc(p)}</option>`).join('');sel.onchange=()=>loadPortfolio(id,sel.value);
  if(!b.positions.length){body.textContent=b.notice||'Aucune position.';card.scrollIntoView({behavior:'smooth'});return}
  const eq=b.positions.filter(p=>!p.put_call),opt=b.positions.filter(p=>p.put_call);
  const row=p=>`<tr><td>${p.rank??'—'}</td><td class="ticker">${esc(p.issuer_name)}<div class="feedmeta">${esc(p.class_title||'')} · CUSIP ${esc(p.cusip)}${p.put_call?' · <b>'+esc(p.put_call)+'</b>':''}${p.incomplete?' · <span class="amber">incomplet</span>':''}</div></td><td>${fmtUsd(p.value_usd)}</td><td><b>${pct(p.weight)}</b>${p.previous_weight!==null&&p.previous_weight!==undefined?`<div class="feedmeta">avant ${pct(p.previous_weight)}</div>`:''}</td><td>${p.shares===null?'—':Math.round(p.shares).toLocaleString('fr-FR')}</td><td>${p.change?`<span class="tag ${CHG[p.change]||''}">${esc(p.change)}</span>`:'—'}${p.shares_delta_pct!==null&&p.shares_delta_pct!==undefined&&p.change!=='nouvelle'&&p.change!=='inchangée'?`<div class="feedmeta">${p.shares_delta_pct>0?'+':''}${pct(p.shares_delta_pct,0)} d'actions</div>`:''}</td></tr>`;
  body.className='';body.innerHTML=`<div class="grid kpis"><div class="card"><div class="klabel">POSITIONS (HORS OPTIONS)</div><div class="kvalue">${b.totals.positions}</div><div class="kmeta">Période ${esc(b.period)}</div></div><div class="card"><div class="klabel">VALEUR DÉCLARÉE</div><div class="kvalue">${fmtUsd(b.totals.equity_value_usd)}</div><div class="kmeta">Périmètre 13F</div></div><div class="card"><div class="klabel">POIDS DES 10 PREMIÈRES</div><div class="kvalue">${pct(b.totals.top10_weight,0)}</div><div class="kmeta">Concentration</div></div><div class="card"><div class="klabel">OPTIONS (NOTIONNEL)</div><div class="kvalue">${fmtUsd(b.totals.options_notional_usd)}</div><div class="kmeta">Exclues des poids</div></div></div>
  <div class="tablewrap"><table><thead><tr><th>Rang</th><th>Émetteur</th><th>Valeur</th><th>Poids</th><th>Actions / nominal</th><th>Vs ${esc(b.previous_period||'—')}</th></tr></thead><tbody>${eq.map(row).join('')}${opt.length?`<tr><td colspan="6" class="muted"><b>Options déclarées</b> (valeur = notionnel du sous-jacent, pas une prime)</td></tr>`+opt.map(row).join(''):''}</tbody></table></div>
  ${b.absent_from_filing.length?`<div class="feedmeta" style="margin-top:12px"><b>Absentes du dépôt par rapport à ${esc(b.previous_period)} :</b> ${b.absent_from_filing.map(x=>esc(x.issuer_name)+(x.put_call?' ('+esc(x.put_call)+')':'')+' — '+pct(x.previous_weight)).join(' · ')}<br>Une absence ne prouve pas une vente (périmètre, amendement, changement d'identifiant).</div>`:''}
  <div class="feedmeta" style="margin-top:12px"><b>Sources :</b> ${b.filings.map(f=>`<a href="${esc(f.source_url)}" target="_blank" rel="noopener">${esc(f.form_type)} ${esc(f.accession_number)}</a> déposé le ${esc(f.filing_date)}${f.amendment_type?' ('+esc(f.amendment_type)+')':''}${f.warning?' <span class="amber">'+esc(f.warning)+'</span>':''}`).join(' · ')}${b.warnings.length?'<br><span class="amber">'+b.warnings.map(esc).join(' · ')+'</span>':''}<br>${esc(b.notice)}</div>`;
  card.scrollIntoView({behavior:'smooth',block:'start'})}
 catch(e){body.className='notice';body.textContent='Portefeuille indisponible : '+e.message}}
document.getElementById('investorGrid').addEventListener('click',e=>{const c=e.target.closest('.investor');if(c&&c.dataset.inv&&!e.target.closest('a'))loadPortfolio(c.dataset.inv)});
let smartData=null;
renderSmart=async function(reload){const el=document.getElementById('smartResults');const min=document.getElementById('smartMin').value||2;
 try{if(!smartData||reload){el.className='empty';el.textContent='Chargement…';const r=await getJSON('/api/v1/smart-money?min='+min);if(!r.ok)throw new Error(r.body?.error?.message||'HTTP '+r.status);smartData=r.body}
  const b=smartData,q=norm(document.getElementById('smartSearch').value||''),rows=b.rows.filter(g=>norm(g.issuer_name+' '+g.cusips.join(' ')).includes(q));
  if(!rows.length){el.className='empty';el.textContent='Aucun titre ne satisfait ces filtres pour la période '+(b.period||'—')+'.';return}
  el.className='tablewrap';el.innerHTML=`<div class="feedmeta" style="margin-bottom:8px">Période <b>${esc(b.period)}</b> · ${b.investors_with_filing}/${b.universe_size} gérants ont déposé pour cette période · ${b.count} émetteur(s) détenus par au moins ${b.min_holders} gérant(s) avec un poids ≥ ${pct(b.min_weight,1)} (positions symboliques exclues du décompte).</div><table><thead><tr><th>Émetteur</th><th>Gérants (≥ seuil)</th><th>Dont top 10</th><th>Poids moyen</th><th>Détenteurs (poids dans leur portefeuille)</th></tr></thead><tbody>${rows.map(g=>`<tr><td class="ticker">${esc(g.issuer_name)}<div class="feedmeta">CUSIP ${g.cusips.map(esc).join(', ')}</div></td><td><span class="tag greenbg">${g.holder_count}</span></td><td>${g.top10_holders}</td><td>${pct(g.avg_weight)}</td><td style="white-space:normal">${g.holders.map(h=>esc(h.name)+' <span class="muted">'+pct(h.weight)+' · #'+h.rank+'</span>').join(' · ')}${g.below_threshold.length?'<div class="feedmeta">+ '+g.below_threshold.length+' position(s) symbolique(s) : '+g.below_threshold.map(h=>esc(h.name)+' '+pct(h.weight,2)).join(', ')+'</div>':''}</td></tr>`).join('')}</tbody></table><div class="feedmeta">${esc(b.notice)}</div>`}
 catch(e){el.className='notice';el.textContent='Convergences indisponibles : '+e.message}};
renderSmart(true);
getJSON('/api/v1/smart-money?min=1').then(r=>{if(!r.ok)return;const b=r.body;document.getElementById('kpiTitles').textContent=b.count.toLocaleString('fr-FR');document.getElementById('kpiTitlesMeta').textContent='Période '+b.period+' · '+b.investors_with_filing+' gérants';document.getElementById('kpiConv').textContent=b.rows.filter(x=>x.holder_count>=3).length+(b.count>200?'+':'');document.getElementById('kpiConvMeta').textContent='Période '+b.period+', hors options'}).catch(()=>{});
(async()=>{try{const r=await getJSON('/api/v1/investors?include=all');""")
rep("return `<div class=\"card investor\"><span class=\"tag type\">${esc(FAMILY[x.strategy_family]||x.strategy_family)}</span>",
    "return `<div class=\"card investor\" data-inv=\"${esc(x.id)}\" title=\"Ouvrir le portefeuille\"><span class=\"tag type\">${esc(FAMILY[x.strategy_family]||x.strategy_family)}</span>")
rep("renderSmart();renderHistory();showImport(", "renderHistory();showImport(")

# 19. v0.9 : vues Actions / Fiche / Comparer / Actualités (public/desk2.js), navigation sans import local
rep('<button data-view="opportunities">⌕ &nbsp; Opportunity scanner</button><button data-view="market">▤ &nbsp; Market intelligence</button><button data-view="research">▤ &nbsp; Fundamental research</button><button data-view="sectors">▥ &nbsp; Sector intelligence</button><button data-view="ideas">✧ &nbsp; Investment ideas</button><button data-view="history">◷ &nbsp; Historical data</button>',
    '<button data-view="stocks">◆ &nbsp; Actions (screener)</button><button data-view="stock">◇ &nbsp; Fiche action</button><button data-view="compare">⇄ &nbsp; Comparer</button><button data-view="feed">✦ &nbsp; Actualités &amp; résultats</button>')
rep('<div class="sidefoot">BUILD 0.8 · SEC 13F automatique<br>Collecte quotidienne',
    '<div class="sidefoot">BUILD 0.9 · collecte automatique<br>SEC 13F · XBRL · Finnhub<br><a href="/logout" class="muted">Se déconnecter</a>')
rep('id="modeStatus">● MODE IMPORT LOCAL', 'id="modeStatus">● COLLECTE AUTOMATIQUE')
rep('<div class="topright">', '<div class="topright"><input id="globalSearch" list="globalList" placeholder="Rechercher une action (ticker, nom)…" autocomplete="off"><datalist id="globalList"></datalist>')
rep('OPPORTUNITÉS QUALIFIÉES</div><div class="kvalue">—</div><div class="kmeta">Aucune donnée validée pour l\'instant',
    'ACTIONS SUIVIES</div><div class="kvalue" id="kpiStocks">—</div><div class="kmeta" id="kpiStocksMeta">Chargement')
rep('const titles={', "const titles={stocks:['Actions — screener long terme','Actions détenues par les gérants suivis, triées par qualité, croissance, solidité, conviction et valorisation. Outil de tri, pas une recommandation.'],stock:['Fiche action','Fondamentaux SEC, détention par les gérants, dépôts récents, actualités et prochains résultats.'],compare:['Comparer','Deux à quatre actions côte à côte, sur les mêmes métriques et les mêmes sources.'],feed:['Actualités & résultats','Résultats et événements déposés à la SEC, actualités et calendrier des publications de l’univers suivi.'],")
rep('<section class="view" id="dataengine">', """<section class="view" id="stocks"><div class="card wide"><div class="sectionhead"><h3>Screener — actions à fort potentiel long terme ?</h3><span class="hint" id="stkCount">—</span></div>
<div class="notice" id="stkNotice">Chargement…</div>
<div class="filters"><input id="stkSearch" placeholder="Filtrer : ticker ou nom…"><select id="stkSector"></select><select id="stkMin"><option value="1">≥ 1 gérant à 1 %</option><option value="2">≥ 2 gérants</option><option value="3">≥ 3 gérants</option><option value="5">≥ 5 gérants</option></select><label class="muted"><input type="checkbox" id="stkNoFin"> Hors financières</label><label class="muted"><input type="checkbox" id="stkMoves"> Achats ou renforts ce trimestre</label><button class="btn" id="stkCompare" disabled>Comparer</button></div>
<div class="weights"><span class="klabel">PONDÉRATION DU SCORE</span><div id="stkWeights"></div></div>
<div id="stocksBody" class="empty">Chargement…</div></div></section>
<section class="view" id="stock"><div id="stockBody" class="empty">Choisis une action dans le screener, un portefeuille, Smart Money ou la recherche.</div></section>
<section class="view" id="compare"><div class="card wide"><div class="sectionhead"><h3>Comparer des actions</h3><span class="hint">2 À 4 TICKERS</span></div><div class="filters"><input id="cmpInput" list="cmpList" placeholder="ex. GOOGL, META, MSFT" style="min-width:280px"><datalist id="cmpList"></datalist><button class="btn" id="cmpGo">Comparer</button></div></div><div id="compareBody" class="empty">Saisis 2 à 4 tickers, ou coche des actions dans le screener.</div></section>
<section class="view" id="feed"><div class="card wide"><div class="filters"><input id="feedSearch" placeholder="Filtrer : ticker ou nom…"><select id="feedDays"><option value="7">7 derniers jours</option><option value="14" selected>14 derniers jours</option><option value="30">30 derniers jours</option><option value="60">60 derniers jours</option></select><label class="muted"><input type="checkbox" id="feedResults"> Résultats seulement</label></div></div><div id="feedBody" class="empty">Chargement…</div></section>
<section class="view" id="dataengine">""")
rep('</body>', '<script src="/desk2.js" defer></script></body>')
rep('.tag.redbg{color:var(--red);background:#341c1f}', """.tag.redbg{color:var(--red);background:#341c1f}
#globalSearch{background:#0e151c;border:1px solid var(--line);color:var(--text);border-radius:6px;padding:7px 10px;font-size:12px;min-width:240px}
.tlink{color:var(--green);text-decoration:none;font-weight:600}.tlink:hover{text-decoration:underline}
.pbar{display:inline-block;width:56px;height:6px;background:#1d2934;border-radius:3px;vertical-align:middle;overflow:hidden}.pbar i{display:block;height:100%;background:var(--green)}
.score{font-size:15px;color:var(--green)}th.sortable{cursor:pointer}th.sortable:hover{color:var(--text)}
.weights{display:flex;gap:14px;align-items:center;flex-wrap:wrap;margin:10px 0 14px}#stkWeights{display:flex;gap:16px;flex-wrap:wrap}.wlab{font-size:11px;color:var(--muted)}.wlab input{width:80px;vertical-align:middle}
.grid.six{grid-template-columns:repeat(auto-fit,minmax(170px,1fr))}.card.mini{padding:12px}.kvalue.sm{font-size:20px}
.grid.two{grid-template-columns:repeat(auto-fit,minmax(380px,1fr))}.grid.feed3{grid-template-columns:repeat(auto-fit,minmax(320px,1fr))}
.pillars{display:flex;gap:18px;flex-wrap:wrap;margin-top:14px}.pillars>div{display:flex;flex-direction:column;gap:4px;font-size:11px}
.chart{width:100%;height:auto}.ctick{fill:var(--muted);font-size:10px}.legend{display:flex;gap:14px;font-size:11px;color:var(--muted)}.legend i{display:inline-block;width:10px;height:3px;margin-right:5px;vertical-align:middle}
.feeditem{padding:8px 0;border-bottom:1px solid #1d2934;font-size:12px}.feeditem a{color:var(--text)}.feeditem a:hover{color:var(--green)}
#pfBody td.ticker,#smartResults td.ticker{cursor:pointer}
.view>.card+.card,.view>.card+.grid,.view>.grid+.card,.view>.grid+.grid{margin-top:14px}#stockBody>*+*{margin-top:14px}""")

rep("aucun portefeuille réel n’est préchargé. Version 0.7 : un backend (API + base D1) est en place mais <b>aucun connecteur de données n’est encore actif</b> — l’état réel des sources est affiché dans Data engine. Les imports SEC, cours et fiches de cette page restent locaux à ce navigateur. Les cours et fondamentaux ne sont pas connectés.",
    "version 0.9, collecte automatique. Portefeuilles : dépôts 13F (SEC), jusqu’à 45 jours de retard, positions longues US uniquement. Fondamentaux : comptes déposés à la SEC (XBRL). Cours, actualités et calendrier : Finnhub, différés, servis seulement derrière l’accès privé. Rien n’est estimé ni saisi à la main ; l’état et la fraîcheur de chaque source sont dans Data engine. Aucun écran ne constitue un conseil ou un signal d’achat.")
rep("INSTITUTIONAL INVESTMENT DESK · v0.7 · API /api/v1 (health, data-status) · Market Intelligence par import CSV · DCF manuel · Historique local des instantanés 13F · Comparaison trimestrielle · Cours et fondamentaux non connectés.",
    "INSTITUTIONAL INVESTMENT DESK · v0.9 · SEC 13F + XBRL (quotidien) · OpenFIGI · Finnhub (soirs de bourse) · API /api/v1")
rep("<h3>Screener — actions à fort potentiel long terme ?</h3>", "<h3>Screener long terme</h3>")

open(p, "w", encoding="utf-8").write(s)
print("patch OK")
