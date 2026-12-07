# Univers suivi — décisions (2026-12-07)

**Objectif** (formulé par l'utilisateur) : repérer et reproduire les meilleures idées des meilleurs gérants, voir leurs recoupements, et comprendre leur raisonnement pour s'en inspirer.

**Principe de sélection.** On garde les gérants dont le 13F représente bien la stratégie : portefeuille concentré, faible rotation, peu d'options. Raison : la recherche « Best Ideas » (Anton, Cohen, Polk) montre que la valeur se concentre dans les positions de plus forte conviction, et une faible rotation limite la perte d'information due au délai de 45 jours.

## Changements par rapport au référentiel initial

| Investisseur | Décision | Raison |
|---|---|---|
| Scion (Burry) | Exclu, `inactive` | Enregistrement SEC terminé le 2025-11-10 ; plus de 13F public |
| Bridgewater, Tudor, Caxton, Brevan Howard | Exclus | Fonds macro : le 13F (couvertures, options, milliers de lignes) ne reflète pas la stratégie |
| Greenlight (Einhorn) | Gardé | Déclarant actuel : DME Capital Management, LP (CIK 0001489933) depuis la période 2024-03-31 |
| Icahn | Gardé | Déclarant : Carl C. Icahn à titre individuel |
| Pabrai | Gardé | Déclarant : Dalal Street, LLC ; ancien CIK individuel conservé comme historique |
| Akre, Gardner Russo & Quinn, Markel, Fundsmith, Ruane Cunniff, Semper Augustus, Giverny | Ajoutés | Gérants concentrés de long terme, CIK vérifiés |

Univers suivi : **32 gérants**. Les 5 exclus restent en base (`in_universe = 0`) avec leur raison.

## Critères de maintien, appliqués quand les positions seront importées (incrément 3)

Seuils de départ, à ajuster sur données :
- au plus 50 lignes, ou au moins 60 % de la valeur déclarée sur les 10 premières positions ;
- rotation annuelle inférieure à environ 30 % ;
- au moins 8 trimestres de dépôts consécutifs ;
- options inférieures à 10 % de la valeur déclarée.

Un gérant qui ne respecte plus ces critères est signalé, pas retiré automatiquement.

## Points ouverts

- **Pershing Square** : pas de 13F après la période 2026-03-31 dans les données SEC au 2026-12-07.
- **Oaktree** : pas de 13F après la période 2026-06-30.

Retard, traitement confidentiel ou autre cause : à vérifier, rien n'est conclu.
