# Feuille de route

## Phase 0 — Audit du prototype
- Examiner le HTML existant.
- Cartographier les fonctions réelles, les fonctions de démonstration et les données locales.
- Tester les interactions et corriger les défauts.
- Séparer clairement les données demo des données live.
- Conserver le style visuel général et les modules existants.

Livrable : prototype audité et inventaire des fonctionnalités.

## Phase 1 — Socle de déploiement gratuit
- Créer dépôt GitHub.
- Déployer le front-end sur Cloudflare Pages.
- Créer Worker API.
- Initialiser D1 et migrations SQL.
- Ajouter endpoint health et statut des sources.
- Configurer CI/CD et secrets.
- Documenter déploiement et rollback.

Livrable : application en ligne, backend accessible, base vide opérationnelle.

## Phase 2 — SEC 13F MVP
- Construire le registre des déclarants et CIK vérifiés.
- Détecter les nouveaux dépôts 13F-HR et amendements.
- Télécharger/parser les données.
- Import idempotent.
- Stocker filings et holdings.
- Journaliser les synchronisations.
- Gérer les amendements et erreurs de parsing.
- Afficher la source et le report period.

Livrable : suivi institutionnel réel pour un premier groupe pilote (ex. Berkshire, Pershing Square, Scion, Duquesne), puis extension.

## Phase 3 — Portfolio Diff & Smart Money
- Comparer deux périodes.
- Détecter nouvelles positions, augmentations, réductions et absences.
- Gérer les splits et changements de CUSIP/ticker autant que possible.
- Dédupliquer les entités gestionnaires liées.
- Calculer les convergences sur les investisseurs uniques.
- Exposer les limites de comparaison.

Livrable : historique institutionnel exploitable.

## Phase 4 — Fondamentaux SEC
- Collecter Company Facts / XBRL.
- Construire le dictionnaire des métriques.
- Normaliser les périodes fiscales et unités.
- Calculer FCF, dette nette, marges et ratios.
- Documenter les conventions.
- Comparer les données calculées aux rapports officiels.

Livrable : fiches fondamentales réelles pour sociétés US.

## Phase 5 — Données de marché
- Comparer les fournisseurs gratuits et leurs licences.
- Choisir une source compatible avec l'usage.
- Connecter prix et historiques.
- Contrôler ajustements dividendes/splits.
- Calculer performance et drawdown avec fenêtre explicite.

Livrable : Market Intelligence alimenté par des données vérifiées.

## Phase 6 — Valorisation
- Fiabiliser le calcul DCF.
- Ajouter scénarios prudent/base/optimiste.
- Ajouter matrice de sensibilité.
- Séparer hypothèses et données observées.
- Ajouter comparables simples avec limites.

Livrable : outil d'analyse, pas moteur de recommandation automatique.

## Phase 7 — News & alertes
- Sélectionner des sources ouvertes et autorisées.
- Détecter les nouvelles publications.
- Associer les actualités aux entreprises.
- Résumer avec lien et date, sans reproduire les articles.
- Ajouter alertes optionnelles.

## Phase 8 — Robustesse
- Tests automatiques.
- Sauvegardes et restauration.
- Monitoring des quotas et erreurs.
- Sécurité et limitation des requêtes.
- Contrôle de qualité des données.
- Export complet.

## Ordre de priorité
La priorité n'est pas d'ajouter davantage de widgets. La priorité est de rendre la donnée exacte, traçable, historisée et régulièrement actualisée.
