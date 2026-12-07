# Sources de données et politique de provenance

## 1. SEC EDGAR — source institutionnelle prioritaire

Usages :
- dépôts 13F-HR et 13F-HR/A ;
- identifiants CIK ;
- métadonnées de dépôts et accession numbers ;
- informations XBRL d'entreprises via Company Facts ;
- jeux de données 13F de la SEC pour l'analyse en masse.

Documentation officielle :
- SEC EDGAR : https://www.sec.gov/edgar
- SEC submissions / data APIs : https://www.sec.gov/edgar/sec-api-documentation
- SEC Company Facts : https://www.sec.gov/edgar/sec-api-documentation
- 13F data sets : https://www.sec.gov/data-research/sec-markets-data/form-13f-data-sets
- Formulaire 13F : https://www.sec.gov/files/form13f.pdf

Règles :
- Respecter les politiques de requêtes et le User-Agent demandé par la SEC.
- Ne pas scraper agressivement.
- Utiliser le CIK et l'accession number comme identifiants, pas le seul nom affiché.
- Conserver le document source et la date de dépôt.
- Gérer les amendements 13F-HR/A.
- Vérifier les champs et le format des archives trimestrielles.

Limites fondamentales du 13F :
- Données déclarées après la fin du trimestre, généralement dans les 45 jours.
- Ce n'est pas un portefeuille temps réel.
- Ne couvre pas toutes les classes d'actifs ni toute l'exposition économique.
- Ne révèle pas l'ensemble des positions vendeuses, liquidités ou stratégies.
- Les positions déclarées ne révèlent pas le prix d'achat exact.
- Les options reportables et autres instruments doivent être interprétés selon les règles de déclaration.
- Les positions peuvent être déclarées par un gestionnaire ou sous-conseiller ; éviter les doubles comptes.
- L'absence d'une ligne dans un nouveau dépôt n'est pas toujours une preuve suffisante de liquidation sans contrôle de périmètre et amendements.

## 2. Données financières fondamentales

Priorité de recherche :
1. SEC Company Facts / XBRL pour les sociétés déclarantes américaines.
2. Rapports annuels et trimestriels publiés par les entreprises.
3. Fournisseur API tiers si nécessaire pour normaliser les données, après vérification des conditions gratuites, limites et droits d'usage.

Ne pas confondre :
- chiffre d'affaires GAAP et mesures non-GAAP ;
- résultat net et cash-flow opérationnel ;
- free cash-flow calculé et indicateur défini par l'entreprise ;
- dette brute et dette nette ;
- ROIC calculé avec des conventions variables.

Documenter les formules et conventions de calcul.

## 3. Cours et historiques boursiers

Aucun fournisseur définitif n'a été sélectionné.

Comparer les fournisseurs selon :
- accès gratuit réel et limites quotidiennes ;
- couverture US et internationale ;
- ajustement des splits et dividendes ;
- délai de diffusion ;
- disponibilité des historiques ;
- licence d'affichage et de redistribution ;
- stabilité de l'API ;
- politique de conservation et de cache.

Ne pas présumer qu'une API gratuite autorise une redistribution publique des données.

## 4. Actualités

À ajouter seulement si une source autorisée et stable est disponible.
- Favoriser les flux RSS officiels d'entreprises et publications ouvertes.
- Enregistrer titre, source, URL, date de publication et date de collecte.
- Ne pas copier le contenu intégral d'articles protégés.
- Les actualités doivent être contextualisées et non traitées comme des faits vérifiés sans recoupement.

## 5. Métadonnées de provenance obligatoires

Pour chaque donnée :
- `source_name`
- `source_url` ou identifiant de source
- `retrieved_at`
- `published_at` si disponible
- `period_start` / `period_end`
- `filing_date` si applicable
- `currency`
- `unit`
- `data_status`: reported / calculated / estimated / manual / demo
- `quality_status`: valid / warning / stale / missing / error

## 6. Priorité de réalisation

MVP :
1. SEC 13F.
2. SEC Company Facts pour fondamentaux US.
3. Un seul fournisseur de prix sélectionné après vérification.
4. Actualités en phase ultérieure.
