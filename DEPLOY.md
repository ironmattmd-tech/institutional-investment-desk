# Déploiement

**Statut au 2026-12-07 : DÉPLOYÉ** sur https://institutional-investment-desk.ironmatt-md.workers.dev — /api/v1/health répond `ok`, base migrée. Aucun connecteur de données actif. Le code a été exécuté et testé localement (Workers runtime via Miniflare, D1 locale). Aucun déploiement Cloudflare n'a été fait : il nécessite ton compte. Les étapes ci-dessous sont celles qui ont été exécutées en local, plus les commandes distantes équivalentes, qui n'ont pas été lancées.

## Prérequis

- Node.js 22+, npm.
- Un compte Cloudflare (plan Workers Free suffisant pour cet incrément).
- Python 3 + Playwright seulement pour le test fumée du front (facultatif).

## 1. Local (vérifié)

```bash
npm ci
cp .dev.vars.example .dev.vars          # ENVIRONMENT=local
npm run db:migrate:local                # applique 0001 et 0002 sur la D1 locale (.wrangler/)
npm test                                # 15 tests dans le runtime Workers, D1 migrée à chaque exécution
npm run typecheck
npm run dev                             # http://localhost:8787
curl -s localhost:8787/api/v1/health
curl -s localhost:8787/api/v1/data-status
npm run test:front                      # facultatif, wrangler dev doit tourner
```

Résultat attendu : `/health` → 200, `"status": "ok"`, `"migrated": true` ; `/data-status` → 4 sources `not_connected`, qualité `missing`, 30 investisseurs `needs_review`, 0 CIK, 0 dépôt.

## 2. Production (à exécuter par toi, une fois)

```bash
npx wrangler login
npx wrangler d1 create iid              # copie le database_id renvoyé
```

Remplace `00000000-0000-0000-0000-000000000000` par cet identifiant dans `wrangler.jsonc`, puis :

```bash
npm run db:migrate:remote               # crée le schéma + le référentiel sur la D1 distante
npm run deploy                          # publie Worker + assets sur <nom>.<sous-domaine>.workers.dev
curl -s https://<ton-worker>.workers.dev/api/v1/health
```

Vérification : `/health` doit renvoyer `"environment": "production"` et `"migrated": true`.

## 3. CI/CD (GitHub Actions) — voie recommandée

Avec cette voie, tu n'as **pas** besoin d'éditer `database_id` à la main.

- `ci.yml`, à chaque push : typecheck + tests.
- `ci.yml`, lancé manuellement (Actions → `ci` → *Run workflow* → cocher `deploy`) :
  1. `scripts/ensure-d1.mjs` crée la base `iid` si elle n'existe pas, puis injecte son identifiant dans la copie de travail de `wrangler.jsonc` ;
  2. export de sauvegarde de la base (conservé comme artefact du run) ;
  3. migrations distantes ;
  4. `wrangler deploy` ;
  5. appel de `/api/v1/health` sur l'URL déployée (résultat dans le résumé du run).
- `sec-verify-ciks.yml`, manuel : contrôle des CIK candidats auprès de data.sec.gov. Lecture seule, rapport en artefact et dans le résumé du run.

Secrets GitHub : `CLOUDFLARE_API_TOKEN` (*Workers Scripts: Edit* + *D1: Edit*), `CLOUDFLARE_ACCOUNT_ID`, `SEC_USER_AGENT` (`Nom e-mail`).

Risque non testé : au tout premier déploiement d'un compte, Cloudflare peut exiger de choisir un sous-domaine `workers.dev`. Si l'étape échoue pour cette raison, il faut ouvrir une fois *Workers & Pages* dans le tableau de bord, puis relancer.

## 4. Secrets et variables

| Nom | Où | Incrément |
|---|---|---|
| `APP_VERSION`, `ENVIRONMENT` | `vars` dans `wrangler.jsonc` ; `.dev.vars` en local | 1 |
| `SEC_USER_AGENT` | `npx wrangler secret put SEC_USER_AGENT` (format SEC : `Nom e-mail`) | 2 |
| `SYNC_TOKEN` | `npx wrangler secret put SYNC_TOKEN` | 2 |

Aucun secret n'est dans le dépôt ni dans le front. `.dev.vars` est ignoré par Git.

## 5. Migrations

- Une migration = un fichier `migrations/NNNN_nom.sql`, jamais modifié après application en production.
- Correction d'une migration appliquée → nouvelle migration.
- Wrangler trace les migrations appliquées dans la table `d1_migrations`.
- Toujours appliquer en local et lancer `npm test` avant `--remote`.

## 6. Rollback

- **Code** : `npx wrangler deployments list` puis `npx wrangler rollback <version-id>`. Le rollback ne touche pas la base.
- **Base** : D1 Time Travel (7 jours sur le plan gratuit) — `npx wrangler d1 time-travel info iid` puis `npx wrangler d1 time-travel restore iid --timestamp=<ISO>`. À faire **avant** de revenir à un code qui attend l'ancien schéma.
- **Sauvegarde manuelle** avant toute migration distante : `npx wrangler d1 export iid --remote --output=backup-AAAAMMJJ.sql`.

## 7. Limites connues (plan gratuit, vérifiées le 2026-12-07 — à revérifier au déploiement)

- 100 000 requêtes Worker par jour ; 10 ms de CPU par invocation (y compris cron).
- D1 : 5 M lignes lues et 100 000 écrites par jour ; au-delà, les requêtes échouent jusqu'à minuit UTC. `/data-status` coûte quelques dizaines de lignes lues par appel aujourd'hui ; ce coût croîtra avec `holdings` (le comptage est un `COUNT(*)` sur la table).
- 5 Cron Triggers par compte : aucun n'est utilisé à ce stade.
