# Cahier des charges — Institutional Investment Desk

## 1. Vision

Construire un centre de recherche en investissement accessible depuis un navigateur, qui évite de consulter manuellement plusieurs sites pour suivre les investisseurs institutionnels, les entreprises et les marchés.

Le desk doit transformer les données brutes en informations vérifiables et comparables. Il ne doit pas copier mécaniquement les décisions des grands investisseurs ni émettre des recommandations d'achat automatiques.

## 2. Utilisateurs et usage principal

Usage individuel : recherche, surveillance et analyse d'actions cotées, principalement américaines au démarrage, avec possibilité d'élargir à l'international.

Parcours type :
1. Ouvrir le dashboard et voir l'état des données.
2. Examiner les derniers dépôts institutionnels publiés.
3. Comparer les positions d'un investisseur entre deux trimestres.
4. Identifier les entreprises détenues par plusieurs investisseurs suivis.
5. examiner les fondamentaux et la valorisation de ces entreprises.
6. Ajouter les entreprises pertinentes à une liste de surveillance ou à une idée d'investissement.
7. Revoir l'historique et les hypothèses lors des actualisations suivantes.

## 3. Modules fonctionnels

### 01 — Overview
- Résumé des dépôts nouvellement détectés.
- État des connecteurs et date de dernière actualisation.
- Nombre de fonds/investisseurs suivis.
- Nouvelles positions, renforcements, réductions et sorties détectées.
- Convergences notables.
- Opportunités en surveillance.
- Indicateurs de fraîcheur et de qualité des données.

### 02 — Investor Tracker
- Répertoire des investisseurs/gestionnaires suivis.
- Nom légal, nom usuel, stratégie, société, CIK SEC, site officiel et statut de vérification.
- Historique des dépôts 13F.
- Positions déclarées par période.
- Top positions et poids relatif dans le portefeuille 13F déclaré.
- Comparaison de deux périodes.

Important : le 13F est déposé par un gestionnaire déclarant. Il faut distinguer le fonds/gestionnaire légal, la marque connue et les éventuels sous-conseillers. Ne pas associer un CIK à un investisseur sur simple ressemblance de nom.

### 03 — Smart Money
- Convergences entre investisseurs suivis sur un même émetteur.
- Nombre d'investisseurs ayant déclaré une position.
- Positions nouvelles, augmentées, diminuées ou absentes.
- Pondération relative dans chaque portefeuille 13F déclaré.
- Filtres par stratégie, période, secteur et capitalisation.
- Historique de la convergence.

Ne pas interpréter automatiquement une convergence comme une recommandation. Les déclarations sont retardées et ne révèlent pas nécessairement les positions actuelles.

### 04 — Opportunity Scanner
Présélection paramétrable d'entreprises à examiner :
- forte baisse du cours ;
- écart entre cours et valeur intrinsèque estimée ;
- qualité financière ;
- croissance et rentabilité ;
- endettement et risques ;
- présence dans des portefeuilles institutionnels.

Les seuils sont des filtres de recherche, pas des signaux d'achat. Afficher la date, la source et la qualité de chaque donnée.

### 05 — Market Intelligence
- Cours et historiques boursiers.
- Performance sur différentes périodes.
- Drawdown depuis un plus haut historique calculé sur une fenêtre connue.
- Comparaison à un indice de référence.
- Événements et publications financières.
- Fraîcheur des données.

Ne pas appeler « plus haut historique » un plus haut calculé sur un historique partiel : afficher explicitement la fenêtre couverte.

### 06 — Fundamental Research
Fiche entreprise :
- activité et modèle économique ;
- avantages concurrentiels / moat ;
- qualité du management et allocation du capital ;
- croissance du chiffre d'affaires ;
- marges opérationnelles et nettes ;
- ROIC/ROE, avec définitions explicites ;
- free cash-flow et conversion du résultat en trésorerie ;
- dette nette, échéances et liquidité ;
- dilution et rémunération en actions ;
- risques, cyclicité et dépendances ;
- comparaison avec les pairs.

### 07 — Valuation / DCF
- Prévisions de free cash-flow explicites.
- Hypothèses de croissance, marge, taux d'actualisation et croissance terminale.
- Calcul de valeur d'entreprise et passage à la valeur des capitaux propres.
- Dette nette, trésorerie, intérêts minoritaires et dilution.
- Valeur intrinsèque par action.
- Analyse de sensibilité WACC / croissance terminale.
- Marge de sécurité selon un prix observé et daté.

Toute estimation doit exposer ses hypothèses et ne jamais être présentée comme une donnée officielle.

### 08 — Sector Intelligence
- Classification sectorielle et industrie.
- Comparaison de performances.
- Indicateurs financiers agrégés si les données sont disponibles.
- Actualités et tendances sectorielles.
- Comparables et entreprises concurrentes.

### 09 — Investment Ideas
Registre des idées :
- ticker, entreprise, secteur ;
- thèse d'investissement ;
- catalyseurs ;
- risques et thèse invalidante ;
- valeur intrinsèque estimée ;
- prix observé et date ;
- marge de sécurité ;
- horizon et statut ;
- sources, auteur et date de dernière revue.

### 10 — Historical Data / Data Engine
- Historique des observations.
- Historique des dépôts et snapshots.
- Contrôles qualité.
- Statut des sources et connecteurs.
- Logs d'import et d'actualisation.
- Export et sauvegarde.

## 4. Méthode d'analyse fondamentale

Appliquer le cadre Buffett-Munger comme grille d'analyse, sans le transformer en score magique :
1. Compréhension du business.
2. Prévisibilité et durabilité des revenus.
3. Avantage concurrentiel.
4. Qualité et intégrité du management.
5. Allocation du capital.
6. Rentabilité du capital.
7. Génération de cash-flow.
8. Solidité du bilan.
9. Valeur intrinsèque sous plusieurs scénarios.
10. Marge de sécurité.
11. Risques et biais cognitifs.

## 5. Exigences transversales

- Chaque donnée doit avoir une source, une date de collecte, une période de référence et une unité.
- Afficher clairement les valeurs manquantes : jamais remplacer silencieusement par zéro.
- Distinguer `reported`, `calculated`, `estimated`, `manual` et `demo`.
- Conserver les snapshots historiques au lieu d'écraser les valeurs précédentes.
- Afficher le retard et la fréquence de publication.
- Permettre l'export des données utilisateur.
- Prévoir une interface responsive et accessible.
- Ne pas afficher de recommandation personnalisée ou de promesse de performance.
