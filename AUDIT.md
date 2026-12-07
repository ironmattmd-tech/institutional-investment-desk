# AUDIT — Prototype `institutional_investment_desk_v0.6.html`

Date de l'audit : 2026-12-07. Périmètre : le fichier HTML unique (150 lignes, ~1 500 lignes de code minifié inline), confronté à `docs/*.md`.
Méthode : lecture intégrale du code. **Aucun test d'exécution sur de vrais fichiers SEC** n'a pu être fait ici (sec.gov n'est pas joignable depuis l'environnement de travail) ; les points marqués *[à vérifier sur fichier réel]* sont des déductions du code, pas des constats d'exécution.

Légende : **FAIT** = constaté dans le code ou dans une source officielle citée. **INTERPRÉTATION** = conséquence probable, à confirmer.

---

## 1. Synthèse

Le prototype est une application 100 % navigateur (aucun réseau, aucun backend), qui stocke tout dans `localStorage`. Il contient trois moteurs réellement codés — import SEC 13F (TSV), import de cours CSV, DCF manuel — et cinq vues qui sont des coquilles vides ou statiques.

Les trois défauts les plus graves :

1. **Unités 13F fausses pour toutes les déclarations récentes.** `money(v)` multiplie systématiquement `VALUE` par 1 000. FAIT : depuis le 3 janvier 2023, le Form 13F amendé impose des valeurs arrondies au dollar près et non plus au millier (SEC, *FAQ Form 13F*, Release 34-95148). INTERPRÉTATION : toute position déposée depuis 2023 est affichée 1 000× trop grosse dans Smart Money et dans les variations. *[à vérifier sur un fichier INFOTABLE réel]*. Le `DATA_MODEL_FR.md` reprend la même hypothèse obsolète (« valeur généralement rapportée en milliers ») : à corriger aussi.
2. **Options et actions mélangées.** Les agrégations (positions, convergence, variations) utilisent la clé `CUSIP + TITLEOFCLASS` sans `PUTCALL` ni `SSHPRNAMTTYPE`. Un put est additionné à la ligne action, et un fonds qui ne détient qu'un put sur un titre est compté comme « détenteur » dans la convergence.
3. **Mélange des périodes dans Smart Money.** `renderSmart()` agrège toutes les lignes de la session (`secMapped`), toutes périodes confondues. Un fonds présent au T2 et un autre au T3 forment une « convergence ». Les valeurs d'un même fonds sur deux trimestres sont additionnées.

Conclusion : le prototype est une bonne **maquette d'interface et de vocabulaire** (thème, modules, avertissements de transparence) mais ses calculs 13F ne sont pas réutilisables tels quels. Le backend doit réimplémenter la logique 13F à partir de la spécification SEC, pas porter ce code.

---

## 2. Inventaire des modules

| # | Module (vue) | Ce qui existe réellement | État |
|---|---|---|---|
| 01 | Overview | KPI « 30 investisseurs » codé en dur, 3 KPI à « — », barres de répartition à 100 % codées en dur, journal de veille statique (4 lignes fixes), bloc méthodologie | **Statique** |
| 02 | Investor tracker | Import TSV SEC (SUBMISSION, COVERPAGE, INFOTABLE) ; table de rapprochement CIK → investisseur ; grille des 30 investisseurs avec recherche/filtre ; export/import sauvegarde JSON | **Fonctionnel, défauts majeurs** (§4) |
| 03 | Smart money | Convergence par CUSIP+classe ; variations entre les deux derniers instantanés | **Fonctionnel, défauts majeurs** |
| 04 | Opportunity scanner | Filtre drawdown + décote sur valeur intrinsèque saisie | Fonctionnel sur données locales |
| 05 | Market intelligence | Import CSV de cours, saisie manuelle cours + valeur estimée, tableau dernier cours / drawdown / perf 1 an, export/import JSON | Fonctionnel, défauts moyens |
| 06 | Fundamental research | Fiche entreprise (4 ratios saisis, checklist 6 cases, risques), DCF 2 phases, sauvegarde par ticker, export/import JSON | Fonctionnel (calcul DCF correct) |
| 07 | Valuation / DCF | Pas de vue dédiée : le DCF est dans Fundamental research. Pas de scénarios, pas de matrice de sensibilité | **Absent comme module** |
| 08 | Sector intelligence | Texte + placeholder vide | **Coquille** |
| 09 | Investment ideas | Tableau vide ; bouton « + Nouvelle fiche » = `alert('…prochaine version')` | **Non fonctionnel** |
| 10 | Historical data | Liste des instantanés 13F locaux + suppression | Partiel |
| — | Data engine | Registre de 4 sources codé en dur, compteurs locaux, contrôle qualité descriptif, schéma d'architecture cible | Descriptif |

Navigation : 10 boutons, tous fonctionnels (changement de vue + titre). Responsive : deux media queries (900 px, 560 px) correctes.

---

## 3. Données de démonstration et données locales

FAIT : **aucune donnée financière fictive** n'est préchargée (pas de faux portefeuille, pas de faux cours). C'est conforme à la règle 3.

Données codées en dur, qui ne sont pas des données de marché mais qui posent problème :

- **Liste des investisseurs (`investors`, l. 60-65) divergente du référentiel `INVESTOR_UNIVERSE_FR.md`** :
  - présents dans le HTML mais absents du référentiel : Gotham Asset Management (Joel Greenblatt), Oakmark Funds (Bill Nygren — la marque de Harris Associates, donc proche mais pas identique), Ariel Investments (John Rogers) ;
  - absents du HTML mais présents dans le référentiel : Fairholme, Maverick Capital, Third Avenue Management, Harris Associates (sous ce nom) ;
  - **doublon** : « Stephen Mandel / Lone Pine Capital » et « Lone Pine Capital / Lone Pine Capital » → 29 entités distinctes, pas 30 ; le KPI « 30 » est donc faux ;
  - classement différent : Baupost et Southeastern en Value (référentiel : Contrarian) ; Greenlight et Abrams en Contrarian (référentiel : Value).
  → **Décision : le référentiel `docs/INVESTOR_UNIVERSE_FR.md` fait foi** ; c'est lui qui est versé en base (seed), sans CIK.
- Date « 06 DEC 2026 » codée en dur dans l'en-tête.
- Bandeau « La version 0.2 ajoute… » alors que le build est 0.6 (texte périmé).
- Registre des sources (4 lignes) et compteur « Sources référencées : 4 » codés en dur.

Stockage local (FAIT) :

| Clé `localStorage` | Contenu | Export / import |
|---|---|---|
| `iid_v03_state` | `{snapshots[], mappings{cik→index}}` | JSON, import = **remplacement total** |
| `iid_v04_research` | fiches entreprise par ticker | JSON, import = fusion (écrase les clés identiques sans prévenir) |
| `iid_v05_market` | `{quotes{}, history[]}` | JSON, import = **remplacement total** |

Trois sauvegardes séparées, pas de sauvegarde globale. Aucun étiquetage `reported / calculated / estimated / manual / demo`.

---

## 4. Défauts fonctionnels et de calcul

### 4.1 Import SEC 13F

| Gravité | Constat (FAIT, code) | Conséquence |
|---|---|---|
| Critique | `money()` : `VALUE × 1000` toujours | Valeurs post-2023 ×1 000 (voir §1) |
| Critique | `money()` renvoie `0` si la valeur n'est pas numérique | Remplacement silencieux par zéro, contraire au cahier des charges §5 |
| Critique | Clés d'agrégation sans `PUTCALL` ni `SSHPRNAMTTYPE` (SH vs PRN) | Options additionnées aux actions ; montants nominaux d'obligations additionnés à des nombres d'actions |
| Majeur | Logique d'amendement : si le dernier dépôt est un « NEW HOLDINGS », on retient le 13F-HR initial + les NEW HOLDINGS, **en ignorant une éventuelle RESTATEMENT intermédiaire** | Le rapport remplacé est réutilisé |
| Majeur | Amendement sans type reconnu → retenu seul, comme une restatement | Perte possible du rapport initial |
| Majeur | Tri des dépôts par `FILING_DATE` seule (au jour près) | Deux amendements le même jour : ordre indéterminé |
| Majeur | Fusion des instantanés : les lignes d'un ancien import de la même période **sont conservées** si absentes du nouvel import | Une position retirée par une restatement reste affichée |
| Majeur | Instantanés et mappings indexés par **nom** d'investisseur / **index** dans un tableau | Réordonner la liste réattribue les CIK aux mauvais investisseurs |
| Majeur | Table de rapprochement : la colonne « Dernière période » affiche la **première** rencontrée pour le CIK, pas la dernière | Libellé faux |
| Moyen | `secRows` garde en mémoire toutes les lignes 13F-HR de tous les déclarants avant filtrage | INTERPRÉTATION : un INFOTABLE complet (plusieurs millions de lignes) peut saturer la mémoire du navigateur *[à vérifier]* |
| Moyen | Consigne « importe le même trimestre pour les trois fichiers » | FAIT : les data sets SEC récents sont publiés par fenêtres de 3 mois **de date de dépôt** (ex. `01dec2025-28feb2026_form13f.zip`), pas par trimestre de reporting. Un même trimestre et ses amendements peuvent être répartis sur deux archives |
| Moyen | Pas de prise en compte des 13F combination reports / other managers | Risque de double comptage entre gestionnaires liés |

### 4.2 Smart Money / variations

- Convergence toutes périodes confondues (§1, défaut 3).
- `renderSmart()` lit `secMapped` (mémoire de session) : **après rechargement de la page, Smart Money est vide** alors que les instantanés persistés existent. Incohérence entre vues.
- `renderChanges()` compare les deux derniers instantanés globaux. Si le dernier import ne couvre qu'une partie des investisseurs, **toutes les positions des autres apparaissent « absentes »**. Le texte d'avertissement est bon, mais le calcul ne vérifie pas la couverture par investisseur.
- Pas de normalisation des splits ni des changements de CUSIP (prévu Phase 3, non démarré).

### 4.3 Market intelligence / scanner

- « Écart au plus haut » = plus haut de l'historique **importé**, fenêtre non affichée. Contraire au brief §05 (« afficher explicitement la fenêtre couverte »).
- « Perf. 1 an » : si l'historique couvre moins d'un an, le code prend la première observation disponible → **performance sur une période plus courte présentée comme 1 an**.
- `normDate()` suppose JJ/MM/AAAA ; une date US `12/31/2024` devient `2024-31-12` (date invalide stockée, tri faussé).
- `numVal()` ne remplace que la première virgule : `1,234.56` → NaN → ligne ignorée (comptée comme ignorée, donc visible).
- `close` est préféré à `adj close` sans le signaler : mélange possible de séries ajustées et non ajustées.
- Saisie manuelle : ajoutée à l'historique sans dédoublonnage ticker/date ; la valeur intrinsèque n'a ni date ni version.

### 4.4 DCF

FAIT : le calcul est correct pour le modèle annoncé (FCF croissant à taux constant sur N années, actualisation fin d'année, Gordon sur FCF(N)·(1+g∞), EV − dette nette, ÷ actions). Validation des entrées présente, alerte quand la valeur terminale dépasse 75 % de l'EV : bonne pratique.
Limites : pas de scénarios, pas de matrice WACC × g∞, pas de devise, pas de date du cours, résultat non sauvegardé, croissance terminale négative refusée (choix discutable), intérêts minoritaires et trésorerie non distingués de la dette nette.

### 4.5 Boutons et éléments non fonctionnels

- « + Nouvelle fiche » (Investment ideas) : `alert()` uniquement.
- Sector intelligence : aucun contrôle.
- Classe CSS `tag redbg` utilisée mais **non définie** → les badges « Non connecté » s'affichent en bleu au lieu de rouge.
- KPI Overview et barres de répartition non calculés.

---

## 5. Sécurité et qualité

| Point | Constat | Risque |
|---|---|---|
| Secrets | Aucun secret, aucun appel réseau | OK |
| XSS | `esc()` utilisé presque partout ; **non échappés** : `f.cik`, `f.type` (issus des fichiers importés) dans la table de rapprochement, `x[0..2]` dans la grille investisseurs | Faible (fichiers de l'utilisateur lui-même), mais à corriger |
| Gestion d'erreur | `saveState()` / `saveMarket()` sans `try/catch` | Quota `localStorage` (~5 Mo) dépassé → exception non gérée, interface dans un état incohérent |
| Validation des imports JSON | Vérification minimale de la forme (`Array.isArray`) | Une sauvegarde malformée peut casser le rendu |
| Liens externes | `target=_blank rel=noopener` | OK |
| `onclick` inline | 1 occurrence | Empêche une CSP stricte ; à retirer |
| Provenance | Instantanés : accession + date de dépôt, pas d'URL source ni de date de collecte ; cours : nom du fichier ; ratios saisis : aucune source | Non conforme à la règle 5 |

---

## 6. Écarts prototype ↔ cahier des charges

| Exigence | Prototype | Écart |
|---|---|---|
| Statuts `reported/calculated/estimated/manual/demo` | Absents | Total |
| Provenance (source, date de collecte, période, unité) | Partielle (13F) ou absente | Majeur |
| Valeurs manquantes jamais remplacées par zéro | `money()` → 0 | Violé |
| Univers de 30 investisseurs avec CIK vérifiés et statuts `verified/needs_review/no_13f/inactive/ambiguous` | 29 entités, liste divergente, pas de statut, CIK associés à la main sans contrôle | Majeur |
| Amendements 13F-HR/A | Logique partielle et fausse dans un cas | Majeur |
| Périmètre 13F ≠ portefeuille complet | Bien formulé dans les textes | OK |
| Absence ≠ liquidation | Bien formulé, mais calcul ne vérifie pas la couverture | Partiel |
| Fenêtre explicite pour le plus haut | Non | Écart |
| Historique non écrasé | Écrasé par période lors d'un réimport | Écart |
| Investment ideas, Sector intelligence, Valuation dédiée | Absents | Total |
| Backend, collecte planifiée, base distante | Absents (assumé) | Total |
| Thème sombre, organisation en 10 modules, ton transparent | Présents | **À conserver** |

---

## 7. Validation de l'architecture cible (documentation officielle consultée le 2026-12-07)

**Quotas gratuits relevés (FAITS, docs Cloudflare/SEC) :**

- Workers Free : 100 000 requêtes/jour, **10 ms de CPU par invocation, y compris pour un Cron Trigger**, 50 sous-requêtes externes par invocation, **5 Cron Triggers par compte**.
- Requêtes vers les assets statiques : gratuites et illimitées.
- D1 Free : 5 M lignes lues/jour, 100 000 lignes écrites/jour, 500 Mo par base, 5 Go par compte, 50 requêtes D1 par invocation, 100 paramètres liés par requête, Time Travel 7 jours. Depuis le 1er septembre 2026, les requêtes **échouent** au-delà des quotas journaliers.
- SEC : 10 requêtes/s maximum, User-Agent déclaré obligatoire (nom + e-mail de contact).

**Décision 1 — Workers Static Assets plutôt que Pages + Worker séparés.** Cloudflare recommande désormais de démarrer les nouveaux projets sur Workers, et un même Worker peut servir le front statique et l'API. Avantages ici : une seule unité de déploiement, même origine (pas de CORS à ouvrir), Cron Triggers sur le même Worker, assets gratuits comme sur Pages. Le front reste du HTML/JS statique : la contrainte « Pages pour le front » est remplie dans son intention (hébergement statique gratuit). Réversible : le dossier `public/` peut être déployé sur Pages sans modification.

**Décision 2 — la collecte SEC lourde ne doit probablement pas tourner dans le Worker gratuit.** INTERPRÉTATION, à confirmer par une mesure : avec 10 ms de CPU par invocation, parser le JSON `submissions` d'un gros déclarant puis le XML d'une information table (pas de `DOMParser` natif dans Workers) et écrire des centaines de lignes (≤ 50 requêtes D1, ≤ 100 paramètres par requête) est à la limite. Plan retenu :
- incrément 2 : un *spike* mesure le CPU réel sur 2-3 déclarants pilotes en `wrangler dev` ;
- si ça tient : cron Worker, un déclarant par tick ;
- sinon (alternative gratuite réaliste) : script Node exécuté par **GitHub Actions planifié**, qui télécharge et parse hors Cloudflare puis écrit dans D1 via `wrangler d1 execute --remote` (token API en secret GitHub). Le Worker reste en lecture seule. *Les minutes gratuites GitHub Actions n'ont pas été vérifiées ici — à faire avant de trancher.*

**Volumétrie D1 (INTERPRÉTATION, ordre de grandeur) :** 30 déclarants × quelques centaines de lignes par trimestre = quelques milliers de lignes écrites par trimestre, très en dessous de 100 000/jour et de 500 Mo. Le stockage des documents sources XML bruts se ferait en R2 plutôt qu'en D1 si nécessaire (limite 2 Mo par ligne D1).

**Risque non vérifiable ici :** comportement de la SEC face aux requêtes issues d'IP Cloudflare ou GitHub. À tester dès l'incrément 2 ; ne rien présumer.

---

## 8. Suite donnée à l'audit dans l'incrément 1

Corrigé dans `public/index.html` (patch reproductible : `scripts/patch_front.py` appliqué au prototype d'origine, qui reste intact dans `prototype/`) :

| Défaut (§) | Correctif | Vérifié par |
|---|---|---|
| Unités 13F ×1 000 (§1) | Unité choisie selon la date de dépôt : dollars à partir du 2023-01-03, milliers avant | `test/front_smoke.py` (données synthétiques) |
| Zéro silencieux (§4.1) | Valeur illisible → non comptée, ligne marquée « incomplet » | idem |
| Options mêlées aux actions (§1) | `PUTCALL` et `SSHPRNAMTTYPE` dans toutes les clés ; options exclues de Smart Money | idem |
| Mélange des périodes (§1) | Smart Money limité à la dernière période de chaque investisseur, avertissement si les périodes diffèrent | idem |
| Lignes obsolètes conservées au réimport (§4.1) | Un réimport remplace toutes les lignes de l'investisseur pour la période | relecture de code |
| « Dernière période » fausse (§4.1) | Période maximale par CIK | relecture de code |
| Mappings par index (§4.1) | Mappings par identifiant stable ; anciens mappings invalidés avec message | relecture de code |
| Liste d'investisseurs divergente (§3) | Alignée sur `INVESTOR_UNIVERSE_FR.md` et sur la base (mêmes identifiants) | test navigateur : 30 cartes |
| KPI « 30 » codé en dur, date codée en dur (§3) | Valeurs lues depuis l'API / date du jour | test navigateur |
| Bouton `alert()` (§4.5) | Bouton désactivé et libellé « non disponible » | — |
| `tag redbg` non défini (§4.5) | Classe ajoutée | capture d'écran |
| XSS mineurs (§5) | `cik`, `type`, grille investisseurs échappés | relecture de code |
| Quota `localStorage` (§5) | `saveState()` sous `try/catch`, message visible, import interrompu | relecture de code |
| Fenêtre du plus haut non affichée, perf 1 an trompeuse, dates ambiguës (§4.3) | Fenêtre affichée ; perf 1 an `—` si historique < 1 an ; dates JJ/MM vs MM/JJ ambiguës refusées et comptées | relecture de code |

**Non corrigé (volontairement, car remplacé par le backend aux incréments 2-3) :** logique d'amendement RESTATEMENT/NEW HOLDINGS, tri des amendements le même jour, contrôle de couverture dans les variations, mémoire de l'import d'un INFOTABLE complet, Smart Money vide après rechargement. Le mode d'import local reste un outil de prototype : ses résultats ne doivent pas être lus comme des données vérifiées.
