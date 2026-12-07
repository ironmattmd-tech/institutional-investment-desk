# Institutional Investment Desk — Dossier de reprise

## Objet
Ce dossier transmet à Claude le contexte, le prototype existant, le cahier des charges et la feuille de route du projet **Institutional Investment Desk**.

Le produit visé est un tableau de bord Web de recherche en investissement qui centralise :
- les portefeuilles déclarés de gestionnaires institutionnels ;
- les changements de positions entre périodes ;
- les convergences entre investisseurs (« Smart Money ») ;
- les données financières et boursières ;
- l'analyse fondamentale de type Buffett-Munger ;
- la recherche d'entreprises potentiellement sous-évaluées ;
- une base historique des observations et analyses.

## Contenu du dossier

- `prototype/institutional_investment_desk_v0.6.html` : dernière maquette HTML disponible dans le projet.
- `docs/PROJECT_BRIEF_FR.md` : vision, périmètre et exigences produit.
- `docs/TECHNICAL_SPEC_FR.md` : architecture cible, composants, sécurité et exigences techniques.
- `docs/DATA_SOURCES_FR.md` : sources de données, limites et règles de provenance.
- `docs/DATA_MODEL_FR.md` : modèle de données proposé.
- `docs/INVESTOR_UNIVERSE_FR.md` : univers initial des investisseurs à suivre.
- `docs/ROADMAP_FR.md` : étapes de développement.
- `CLAUDE_HANDOFF_PROMPT_FR.md` : prompt à transmettre à Claude avec le dossier.

## État réel du projet — à lire impérativement

Le fichier HTML est un **prototype front-end autonome**. Il contient des interfaces et des fonctions locales/import-export, mais il ne constitue pas encore une application de production.

À ce stade, le projet ne possède pas encore :
- de backend déployé ;
- de base de données distante ;
- de collecte SEC automatisée et planifiée ;
- de flux boursier live connecté ;
- de fournisseur de données financières définitivement choisi ;
- d'authentification multi-utilisateur ;
- de pipeline d'actualisation fiable en production.

Les données d'exemple ou saisies manuellement doivent être étiquetées comme telles. Ne jamais présenter des données de démonstration comme des données réelles.

## Choix produit et techniques déjà établis

- Interface : dashboard Web professionnel, thème sombre, responsive.
- Univers : 30 investisseurs, répartis en 5 familles de stratégies.
- Actualisation souhaitée : quotidienne pour les données de marché et les actualités ; au fil des publications pour les 13F.
- Hébergement souhaité : gratuit ou utilisable sur les offres gratuites, sans VPS payant.
- Piste d'architecture : GitHub + Cloudflare Pages/Workers + Cloudflare D1 + Cron Triggers.
- Source institutionnelle primaire : SEC EDGAR.
- Langue de l'interface : français, avec terminologie financière anglaise lorsqu'elle est standard.
- Philosophie : faits, calculs et estimations clairement séparés ; traçabilité de chaque donnée.

Les limites et quotas des offres gratuites évoluent. Vérifier la documentation officielle avant de figer les choix et ne pas promettre un coût nul permanent.
