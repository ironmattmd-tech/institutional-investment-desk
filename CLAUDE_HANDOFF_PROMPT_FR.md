# Prompt de reprise à donner à Claude

Tu reprends le projet **Institutional Investment Desk**. Lis intégralement `README_FR.md` et tous les fichiers du dossier `docs/`, puis inspecte le prototype HTML dans `prototype/`.

## Mission
Faire évoluer le prototype en une application Web de recherche en investissement réellement exploitable, hébergée sur une architecture gratuite ou sur des plans gratuits, sans VPS payant.

## Règles non négociables
1. Commence par auditer le code existant avant de le réécrire.
2. Ne prétends jamais qu'une fonction est terminée si elle n'est pas implémentée et testée.
3. Ne fabrique aucune donnée financière, position institutionnelle, date, CIK, cours ou actualité.
4. Toute donnée doit être marquée comme `reported`, `calculated`, `estimated`, `manual` ou `demo`.
5. Toute donnée externe doit conserver sa source, sa date de collecte, sa période de référence et ses unités.
6. Affiche les erreurs, retards et données manquantes au lieu de les masquer.
7. Ne mets jamais de clé API secrète dans le front-end.
8. Respecte les limites, conditions d'utilisation et politiques de requêtes des fournisseurs.
9. Vérifie les quotas gratuits actuels des services avant de les retenir ; ils peuvent changer.
10. Conserve le thème sombre et l'organisation en modules du prototype, sauf raison technique argumentée.
11. Privilégie une livraison incrémentale, testée et documentée.
12. N'assimile pas une convergence institutionnelle à un signal d'achat.

## Cible technique envisagée
- GitHub pour le code.
- Cloudflare Pages pour le front-end.
- Cloudflare Workers pour l'API.
- Cloudflare D1 pour la base de données.
- Cron Triggers pour les tâches planifiées.
- SEC EDGAR comme première source de données institutionnelles.
Valide cette architecture à partir de la documentation officielle à jour. Si une contrainte technique ou de quota la rend inadaptée, explique-la et propose une alternative gratuite réaliste.

## Première tâche obligatoire : audit
Avant toute modification :
- liste les modules et fonctions réellement présents dans le HTML ;
- repère les données de démonstration et les données locales ;
- identifie les boutons non fonctionnels ;
- vérifie le stockage local, l'import/export et les calculs ;
- identifie les risques de sécurité et de qualité ;
- produis un rapport `AUDIT.md` avec les écarts entre prototype et cahier des charges.

Ne commence pas par inventer un backend complet avant cet audit.

## Deuxième tâche : plan d'implémentation
Propose un plan technique découpé en petits incréments :
- structure des répertoires ;
- schéma D1 et migrations ;
- Worker API ;
- front-end ;
- tests ;
- déploiement ;
- secrets et variables d'environnement.

## Troisième tâche : premier MVP concret
Construis le premier incrément qui peut être vérifié :
1. dépôt structuré ;
2. Pages + Worker minimal ;
3. D1 initialisée ;
4. `/api/v1/health` ;
5. `/api/v1/data-status` ;
6. migrations documentées ;
7. procédure de déploiement reproductible.

Ensuite, passe au connecteur SEC. Ne fais pas semblant de synchroniser les données avant que le connecteur fonctionne réellement.

## Exigences SEC 13F
- Associer chaque gestionnaire à un CIK vérifié.
- Supporter 13F-HR et 13F-HR/A.
- Conserver accession number et report period.
- Parser les positions en respectant les unités.
- Dédupliquer les imports.
- Gérer les amendements.
- Conserver les documents sources.
- Ne pas appeler les positions « portefeuille complet » : il s'agit du périmètre déclarable 13F.
- Tenir compte du délai de publication et des limites réglementaires.
- Ne pas déduire une liquidation simplement d'une ligne absente sans analyse des amendements, du périmètre et de l'identité du titre.

## Critères d'acceptation
Un incrément est considéré comme terminé seulement si :
- le code correspondant existe ;
- les tests passent ;
- la procédure d'installation fonctionne ;
- les données affichées sont traçables ;
- les limites connues sont documentées ;
- le statut de déploiement est explicite.

Commence par le rapport d'audit, puis présente les décisions techniques et les fichiers modifiés. Ne te contente pas de décrire ce que tu ferais : implémente le premier incrément après l'audit si l'environnement le permet.
