# Spécification technique — cible de déploiement

## 1. Architecture proposée

Stack privilégiée pour minimiser les coûts :
- GitHub : dépôt Git, historique et déploiement continu.
- Cloudflare Pages : hébergement de l'interface statique.
- Cloudflare Workers : API backend et logique métier.
- Cloudflare D1 : base SQLite managée.
- Cloudflare Cron Triggers : tâches planifiées.
- Optionnel : Cloudflare R2 pour archives volumineuses/export, si nécessaire.

Cette stack est une cible à valider selon les quotas gratuits en vigueur. Éviter les dépendances à des fonctions payantes sans avertissement préalable.

## 2. Architecture logique

Browser
  -> Cloudflare Pages (frontend)
  -> /api/* Cloudflare Worker
       -> D1 (référentiels, snapshots, analyses)
       -> SEC EDGAR (collecte réglementaire)
       -> fournisseur de cours (à sélectionner)
       -> fournisseur de données financières (à sélectionner)
       -> fournisseur d'actualités (optionnel)
  -> Cron Triggers (collecte quotidienne / vérification des dépôts)

Le navigateur ne doit jamais contenir de clés API privées. Les secrets doivent être configurés comme secrets d'environnement du Worker.

## 3. Principes d'implémentation

- TypeScript recommandé pour Workers ; JavaScript possible si le prototype l'impose.
- Frontend vanilla JS possible au premier incrément ; éviter une migration de framework non nécessaire.
- API versionnée, par exemple `/api/v1/...`.
- Validation des entrées côté serveur.
- Pagination pour les listes et historiques.
- Gestion des erreurs explicite.
- Retry avec backoff pour erreurs transitoires.
- Respect strict des limites et politiques de chaque source.
- Cache des réponses externes quand les conditions d'utilisation le permettent.
- Déduplication idempotente des imports.
- Logs structurés sans secrets.
- Tests unitaires sur parsing, mapping CIK, comparaisons et calculs DCF.

## 4. Endpoints envisagés

- `GET /api/v1/health`
- `GET /api/v1/data-status`
- `GET /api/v1/investors`
- `GET /api/v1/investors/:id`
- `GET /api/v1/investors/:id/filings`
- `GET /api/v1/filings`
- `GET /api/v1/filings/:accession`
- `GET /api/v1/holdings?filing_id=...`
- `GET /api/v1/portfolio-diff?from=...&to=...`
- `GET /api/v1/smart-money?period=...`
- `GET /api/v1/companies`
- `GET /api/v1/companies/:ticker/fundamentals`
- `GET /api/v1/companies/:ticker/prices`
- `GET /api/v1/companies/:ticker/valuation`
- `POST /api/v1/ideas`
- `GET /api/v1/ideas`
- `POST /api/v1/sync/sec` (protégé, si déclenchement manuel nécessaire)

Les endpoints sont indicatifs : Claude doit les adapter à la structure finale et documenter les contrats JSON.

## 5. Planification des tâches

- Quotidien : vérifier les nouvelles publications et actualiser les prix disponibles.
- Au fil des dépôts : importer les nouveaux 13F-HR / amendements.
- Quotidien ou hebdomadaire : actualiser les fondamentaux selon le fournisseur et les périodes disponibles.
- Quotidien : actualiser les actualités uniquement si une source autorisée et stable est retenue.
- Mensuel/trimestriel : contrôles de cohérence et réconciliation.

Le système doit afficher `last_attempt_at`, `last_success_at`, `source_period` et `status`.

## 6. Sécurité

- Ne pas exposer les tokens API dans le HTML, le JavaScript livré au navigateur ou Git.
- Utiliser les secrets Worker.
- Protéger les endpoints d'administration et de synchronisation.
- Ajouter des limites de requêtes.
- Valider les fichiers importés et leurs tailles.
- Échapper les contenus affichés pour prévenir les injections XSS.
- Politique CORS restrictive.
- Ne pas stocker de données personnelles inutiles.
- Fournir un mécanisme de sauvegarde/export et de restauration.

## 7. Déploiement attendu

1. Créer le dépôt GitHub.
2. Ajouter le prototype et les documents.
3. Créer l'application Pages et le Worker.
4. Initialiser les migrations D1.
5. Configurer les variables et secrets.
6. Déployer l'interface et l'API.
7. Vérifier `/api/v1/health`.
8. Lancer une collecte SEC de test.
9. Vérifier les logs, données et dates.
10. Documenter les procédures d'exploitation.

## 8. Contraintes de qualité

- Pas de données fictives dans les vues de production.
- Un mode démo doit être explicitement identifié.
- Les erreurs de source ne doivent pas être masquées.
- Ne jamais écraser une donnée historique sans conserver la provenance.
- Ne pas promettre des données temps réel si le fournisseur ne les fournit pas.
- La disponibilité et les quotas des plans gratuits doivent être vérifiés au moment du déploiement.
