# Institutional Investment Desk

Application Web de recherche en investissement : front statique (thème sombre, 10 modules) + API Cloudflare Worker + base D1.

**Version 0.8.0.** Collecte automatique quotidienne des 13F (SEC → D1, via GitHub Actions `sync-13f`, 06:23 UTC) pour les 32 gérants de l'univers, sur 9 trimestres glissants. Cours et fondamentaux : non collectés.

| Document | Rôle |
|---|---|
| `AUDIT.md` | Audit du prototype v0.6, écarts au cahier des charges, validation de l'architecture |
| `PLAN.md` | Décisions techniques et incréments |
| `docs/UNIVERSE.md` | Univers suivi (32 gérants), exclusions et critères |
| `docs/CIK_CANDIDATES.md` | Historique des CIK candidats et de leurs preuves |
| `DEPLOY.md` | Installation, déploiement, rollback, limites (statut de déploiement inclus) |
| `docs/` | Cahier des charges d'origine |
| `prototype/` | Prototype v0.6 d'origine, non modifié |

## Endpoints

| Méthode | Chemin | Réponse |
|---|---|---|
| GET | `/api/v1/health` | 200 `{status:"ok", version, environment, checks.database{ok, latency_ms, migrated}}` ; 503 `status:"degraded"` avec l'erreur |
| GET | `/api/v1/investors[?include=all]` | Univers suivi (ou tout le référentiel) avec déclarants SEC, CIK et preuve de vérification |
| GET | `/api/v1/investors/:id/portfolio[?period=AAAA-MM-JJ]` | Portefeuille 13F résolu (amendements), poids hors options, variations de quantités vs période précédente, positions absentes, sources |
| GET | `/api/v1/smart-money[?period=&min=2]` | Convergences : investisseurs uniques par CUSIP, même période, hors options et obligations |
| GET | `/api/v1/data-status` | État de chaque source (`connection_status`, `quality_status` ∈ valid/warning/stale/missing/error, `reason`, `last_attempt_at`, `last_success_at`, `source_period`, `last_error`, `publication_lag`) + volumétrie (investisseurs par statut, CIK vérifiés, dépôts, positions) |

Erreurs : JSON `{error:{code,message}}` — 404 route inconnue, 405 méthode non autorisée, 500 avec le message.

## Démarrage rapide

```bash
npm ci && cp .dev.vars.example .dev.vars && npm run db:migrate:local && npm test && npm run dev
```
