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
rep("BUILD 0.6 · DATA CONTROL CENTER<br>Import local des données SEC", "BUILD 0.7 · API + D1<br>Connecteurs : aucun actif")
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

open(p, "w", encoding="utf-8").write(s)
print("patch OK")
