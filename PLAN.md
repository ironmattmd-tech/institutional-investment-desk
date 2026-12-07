# Plan d'implémentation

Principe : chaque incrément est livré avec code, tests, procédure, limites et statut de déploiement. Un incrément n'est « terminé » que si ces six éléments existent (critères d'acceptation du handoff).

## Décisions techniques (justifiées dans `AUDIT.md` §7)

- **Un seul Worker avec Static Assets** sert le front (`public/`) et l'API (`/api/v1/*`). Pas de CORS : même origine. Pages reste possible pour `public/` sans modification.
- **TypeScript** côté Worker, **vanilla JS** côté front (pas de migration de framework).
- **D1** comme base ; schéma versionné dans `migrations/` ; les données de référence (sources, univers d'investisseurs) sont aussi des migrations, donc reproductibles à l'identique en local et en production.
- **Tests** : Vitest exécuté **dans le runtime Workers** (`@cloudflare/vitest-plugin`, Miniflare), avec une D1 locale migrée à chaque exécution. Pas de mock de base de données.
- **Ingestion SEC** : décidée après mesure (incrément 2) entre cron Worker et GitHub Actions planifié.

## Structure du dépôt

```
.
├── AUDIT.md / PLAN.md / DEPLOY.md / README.md
├── wrangler.jsonc            config Worker + assets + D1
├── migrations/               SQL D1 numérotés (schéma + référentiel)
├── src/                      Worker (TypeScript)
│   ├── index.ts              routage
│   ├── http.ts               réponses JSON, en-têtes de sécurité
│   └── routes/               un fichier par endpoint
├── public/                   front statique (prototype conservé + branchement API)
├── test/                     tests Vitest (runtime Workers)
├── docs/                     documents de cadrage d'origine
└── prototype/                v0.6 d'origine, non modifié (référence d'audit)
```

## Schéma D1

| Migration | Contenu | Incrément |
|---|---|---|
| `0001_core.sql` | `sources`, `investors`, `investor_filers` (un investisseur → plusieurs CIK déclarants), `filings`, `holdings`, `sync_runs` | 1 |
| `0002_reference_seed.sql` | source SEC EDGAR + 30 investisseurs du référentiel, **sans CIK**, statut `needs_review` | 1 |
| `0003_*` | `companies`, `security_mappings` (CUSIP→ticker daté) | 3 |
| `0004_*` | `financial_facts` | 4 |
| `0005_*` | `price_observations` | 5 |
| `0006_*` | `valuation_models`, `investment_ideas` | 6 |

Écarts assumés par rapport à `DATA_MODEL_FR.md` :
- `holdings.value_usd_thousands` remplacé par `value_reported` + `value_unit` (`USD` ou `USD_THOUSANDS`) : l'unité a changé en 2023 et doit être conservée telle que déposée.
- Ajout de `put_call`/`share_type` dans la clé de comparaison (pas dans la contrainte d'unicité, qui reste le hash de ligne source).
- Ajout de `investor_filers` : un CIK appartient à une entité déclarante, pas à un « investisseur » au sens du référentiel.
- Les tables non utilisées par un incrément ne sont créées qu'avec lui (pas de schéma spéculatif).

## Incréments

### 1 — Socle (ce livrable)
Worker + assets, D1 migrée, `GET /api/v1/health`, `GET /api/v1/data-status`, front branché sur ces deux endpoints, corrections des défauts critiques du prototype qui resteraient visibles en production (unités 13F, zéro silencieux, options mélangées), tests, `DEPLOY.md`.

### 2 — Connecteur SEC : registre CIK + détection des dépôts (en cours)

Fait : client SEC (User-Agent obligatoire, ≤ 4 req/s, retry sur 429/5xx), lecture du JSON submissions, 32 CIK candidats documentés (`docs/CIK_CANDIDATES.md`), workflow de vérification, tests. Non fait : vérification réelle (exige la SEC, donc GitHub Actions), validation utilisateur, insertion en base, détection planifiée.

- Spike de mesure CPU (Worker gratuit vs GitHub Actions) → décision écrite.
- `investor_filers` rempli **à la main avec preuve** (URL EDGAR de la page déclarant + date de vérification) ; aucun CIK sans preuve. Statuts `verified / needs_review / no_13f / inactive / ambiguous`.
- Lecture de `data.sec.gov/submissions/CIK##########.json`, détection des 13F-HR et 13F-HR/A, insertion idempotente dans `filings` (clé : accession number), journal `sync_runs`.
- User-Agent déclaré via secret `SEC_USER_AGENT`, débit ≤ 10 req/s (cible bien plus basse), retry avec backoff sur 429/5xx.
- Endpoints : `GET /api/v1/investors`, `/investors/:id`, `/investors/:id/filings`, `/filings/:accession`.

### 3 — Parsing des information tables + diff
- Parser XML 13F (tests sur documents SEC réels téléchargés et versionnés en fixtures, avec leur URL d'origine).
- Unité déduite de la date de dépôt et contrôlée contre le total de la page de résumé.
- Résolution des amendements par période : RESTATEMENT remplace, NEW HOLDINGS complète, la chaîne est conservée.
- `portfolio-diff` par investisseur avec contrôle de couverture ; « absent » ≠ « vendu ».
- `smart-money` par période, investisseurs uniques, options exclues par défaut.

### 4 — Fondamentaux SEC (Company Facts / XBRL)
### 5 — Prix (fournisseur choisi après comparaison des licences)
### 6 — Valorisation (scénarios, sensibilité) et Investment ideas en base
### 7 — Actualités (sources autorisées seulement)
### 8 — Robustesse (sauvegarde D1, monitoring quotas, limitation de débit)

## Tests

- Incrément 1 : routage, codes HTTP, santé DB, état des sources sans collecte, reflet d'un `sync_run`, contraintes SQL (statuts, unicité), cohérence du référentiel (30 investisseurs, 6 par famille, 0 CIK).
- Incréments suivants : parsing sur fixtures réelles, idempotence (double import = 0 ligne écrite), amendements, unités, diff.

## Déploiement, secrets et variables

| Nom | Type | Usage |
|---|---|---|
| `APP_VERSION` | var (`wrangler.jsonc`) | Exposée par `/health` |
| `ENVIRONMENT` | var | `local` / `production` |
| `SEC_USER_AGENT` | **secret** (incrément 2) | « Nom e-mail » exigé par la SEC ; secret pour ne pas versionner l'e-mail |
| `SYNC_TOKEN` | **secret** (incrément 2) | Protège `POST /api/v1/sync/sec` |
| `CLOUDFLARE_API_TOKEN` | secret GitHub Actions | Déploiement CI / écriture D1 si ingestion hors Worker |

Procédure : voir `DEPLOY.md`.
