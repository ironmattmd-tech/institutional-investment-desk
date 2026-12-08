# Protocole du backtest des portefeuilles clones 13F

Figé le 2026-12-08, **avant tout calcul de résultat**. Toute modification ultérieure est datée dans la section « Écarts au protocole » en bas de ce fichier, avec sa raison. L'objectif est d'éviter d'ajuster les règles après avoir vu les chiffres.

## Question

Les portefeuilles construits à partir des 13F des gérants suivis battent-ils le S&P 500 (SPY) et le Nasdaq-100 (QQQ) une fois le délai réel de publication respecté ? Le score de tri du screener ajoute-t-il quelque chose par rapport à l'univers sans filtre ?

## Données

- **13F** : dépôts 13F-HR et 13F-HR/A au format XML (à partir de la mi-2013 ; avant, les dépôts sont en texte libre et ne sont pas exploités). Gérants : les 32 de l'univers actuel, y compris les anciens déclarants rattachés (par exemple Greenlight Capital avant DME Capital Management).
- **Correspondance CUSIP → ticker** : OpenFIGI. Elle est **validée** par le cours implicite du 13F (valeur déclarée / nombre d'actions) comparé au cours de clôture non ajusté des dividendes de la fin de trimestre, ramené à la base d'actions d'avant split. Écart toléré : 15 %. Une correspondance qui échoue est rejetée (cas typique : ticker réattribué à une autre société), et le titre compte alors comme non couvert.
- **Cours** : clôtures quotidiennes ajustées (dividendes et splits) via l'API chart de Yahoo Finance. Indices : SPY et QQQ, ajustés des dividendes.
- **Fondamentaux pour le score** : SEC companyfacts (XBRL), en ne gardant que les faits **déposés avant la date de formation**.

## Calendrier (sans look-ahead)

- Période de rapport P = fin de trimestre. Date de formation T = premier jour de bourse au moins 46 jours après P.
- Un dépôt n'est utilisé que si sa date de dépôt est **strictement antérieure à T**. Les amendements suivent la même règle (RESTATEMENT remplace, NEW HOLDINGS s'ajoute).
- Un gérant sans dépôt pour la période P avant T est absent de ce trimestre. Ses positions plus anciennes ne sont pas reprises.
- Détention de T(P) jusqu'à T(P suivant). Achat et vente au cours de clôture de T. Les poids dérivent librement pendant le trimestre.

## Stratégies (pondération égale)

Les positions sont agrégées par émetteur (6 premiers caractères du CUSIP), hors options et obligations. Le poids d'une position est calculé sur la valeur actions déclarée par le gérant.

| Code | Contenu |
|---|---|
| CONSENSUS3 | Émetteurs détenus à au moins 1 % par au moins 3 gérants |
| CONSENSUS2 | Idem, au moins 2 gérants |
| BEST1 | Première position de chaque gérant (sa plus forte conviction) |
| BEST3 | Les 3 premières positions de chaque gérant |
| UNIVERSE | Tous les émetteurs détenus à au moins 1 % par au moins un gérant (témoin) |
| SCORE_TOP20 | Les 20 meilleurs scores de tri parmi les titres d'UNIVERSE dont le score est calculable |
| SCORE_BOTTOM20 | Les 20 moins bons (contrôle de monotonie) |
| SCORE_UNIV | Tous les titres d'UNIVERSE dont le score est calculable (témoin direct de SCORE_TOP20) |

Le score reprend la méthode du screener :
- cinq piliers en centiles dans l'univers du trimestre : qualité, croissance, solidité, conviction et valorisation ;
- pondérations par défaut 30 / 20 / 15 / 20 / 15 ;
- au moins 3 piliers disponibles.

La valorisation utilise la capitalisation à T, calculée comme le cours non ajusté multiplié par le dernier nombre d'actions diluées publié.

## Coûts et trésorerie

- 10 points de base par unité de rotation (Σ|Δpoids|) à chaque rééquilibrage.
- Un titre sans cours à T est exclu de la formation, et la perte de couverture est mesurée.
- Un titre dont la série de cours s'arrête en cours de trimestre est figé à son dernier cours jusqu'au rééquilibrage, ce qui revient à le passer en trésorerie à rendement nul.

## Mesures

- **Rendement et risque** : CAGR, volatilité annualisée (quotidienne), Sharpe à taux sans risque nul (à interpréter avec prudence), drawdown maximal quotidien.
- **Excès de rendement trimestriel contre SPY et QQQ** : moyenne, écart-type, t-stat (moyenne / (écart-type / √n)), n, part des trimestres gagnants, écart de CAGR.
- **Apport du score** :
  - écart SCORE_TOP20 − SCORE_UNIV et SCORE_TOP20 − SCORE_BOTTOM20 ;
  - corrélation de rang (Spearman) entre le score à T et le rendement du trimestre suivant, en moyenne sur les trimestres avec sa t-stat.
- **Couverture** : part des noms visés effectivement achetés, en moyenne et au minimum.
- **Sous-périodes** : 2013–2019 et 2020–2026.

## Biais connus, non corrigés et signalés

1. **Sélection rétrospective des gérants** : l'univers a été choisi en décembre 2026, en partie sur la réputation acquise. C'est le biais principal : il gonfle tout résultat positif des stratégies 13F (pas l'écart SCORE_TOP20 / SCORE_UNIV, qui compare deux portefeuilles issus du même univers).
2. **Survie dans les cours** : Yahoo ne fournit souvent plus les titres radiés. La couverture est mesurée. Les titres manquants sont souvent des sociétés rachetées (retour plutôt positif) ou en faillite (négatif).
3. **Périmètre du 13F** : positions longues sur actions américaines seulement ; ni shorts, ni cash, ni titres étrangers.
4. **Score à date** : les tickers actuels servent à retrouver le CIK, donc les sociétés disparues n'ont pas de score. Les deux bras du test du score subissent ce biais de la même façon.

## Écarts au protocole

(aucun à ce jour)
