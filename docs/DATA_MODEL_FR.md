# Modèle de données proposé

Modèle relationnel initial pour Cloudflare D1 / SQLite.

## Tables de référence

### investors
- `id` TEXT PRIMARY KEY
- `display_name` TEXT NOT NULL
- `legal_name` TEXT
- `manager_name` TEXT
- `strategy_family` TEXT
- `strategy_description` TEXT
- `sec_cik` TEXT
- `cik_verified` INTEGER DEFAULT 0
- `website_url` TEXT
- `tracking_status` TEXT
- `notes` TEXT
- `created_at` TEXT
- `updated_at` TEXT

### companies
- `id` TEXT PRIMARY KEY
- `ticker` TEXT
- `company_name` TEXT
- `cik` TEXT
- `exchange` TEXT
- `sector` TEXT
- `industry` TEXT
- `currency` TEXT
- `is_active` INTEGER DEFAULT 1

### sources
- `id` TEXT PRIMARY KEY
- `source_name` TEXT
- `source_type` TEXT
- `base_url` TEXT
- `terms_url` TEXT
- `status` TEXT
- `notes` TEXT

## Déclarations et positions

### filings
- `id` TEXT PRIMARY KEY
- `investor_id` TEXT
- `cik` TEXT NOT NULL
- `accession_number` TEXT NOT NULL UNIQUE
- `form_type` TEXT
- `filing_date` TEXT
- `report_period` TEXT
- `is_amendment` INTEGER DEFAULT 0
- `amendment_number` TEXT
- `source_url` TEXT
- `retrieved_at` TEXT
- `parse_status` TEXT

### holdings
- `id` TEXT PRIMARY KEY
- `filing_id` TEXT NOT NULL
- `cusip` TEXT
- `issuer_name` TEXT
- `class_title` TEXT
- `ticker` TEXT
- `value_usd_thousands` REAL
- `shares_or_principal` REAL
- `share_type` TEXT
- `put_call` TEXT
- `investment_discretion` TEXT
- `other_manager` TEXT
- `voting_sole` REAL
- `voting_shared` REAL
- `voting_none` REAL
- `source_row_hash` TEXT
- UNIQUE(`filing_id`, `source_row_hash`)

Important : conserver les valeurs et unités exactes de la source. Le mapping CUSIP -> ticker doit être une table séparée et datée, car le mapping n'est pas toujours univoque.

### security_mappings
- `id` TEXT PRIMARY KEY
- `cusip` TEXT
- `ticker` TEXT
- `company_id` TEXT
- `valid_from` TEXT
- `valid_to` TEXT
- `mapping_source` TEXT
- `confidence` TEXT

## Données de marché et fondamentales

### price_observations
- `id` TEXT PRIMARY KEY
- `company_id` TEXT
- `observation_date` TEXT
- `open` REAL
- `high` REAL
- `low` REAL
- `close` REAL
- `adjusted_close` REAL
- `volume` REAL
- `currency` TEXT
- `source_id` TEXT
- `retrieved_at` TEXT

### financial_facts
- `id` TEXT PRIMARY KEY
- `company_id` TEXT
- `metric_key` TEXT
- `metric_label` TEXT
- `value` REAL
- `unit` TEXT
- `currency` TEXT
- `period_start` TEXT
- `period_end` TEXT
- `filing_date` TEXT
- `fiscal_year` INTEGER
- `fiscal_period` TEXT
- `accounting_standard` TEXT
- `source_id` TEXT
- `data_status` TEXT
- `retrieved_at` TEXT

## Analyse utilisateur

### valuation_models
- `id` TEXT PRIMARY KEY
- `company_id` TEXT
- `model_name` TEXT
- `model_version` TEXT
- `assumptions_json` TEXT
- `enterprise_value` REAL
- `equity_value` REAL
- `intrinsic_value_per_share` REAL
- `margin_of_safety` REAL
- `scenario` TEXT
- `created_at` TEXT
- `updated_at` TEXT

### investment_ideas
- `id` TEXT PRIMARY KEY
- `company_id` TEXT
- `thesis` TEXT
- `catalysts` TEXT
- `risks` TEXT
- `invalidation_conditions` TEXT
- `status` TEXT
- `target_price` REAL
- `intrinsic_value` REAL
- `review_date` TEXT
- `created_at` TEXT
- `updated_at` TEXT

### sync_runs
- `id` TEXT PRIMARY KEY
- `source_id` TEXT
- `job_name` TEXT
- `started_at` TEXT
- `finished_at` TEXT
- `status` TEXT
- `records_seen` INTEGER
- `records_inserted` INTEGER
- `records_updated` INTEGER
- `error_message` TEXT

## Règles de calcul essentielles

- Position 13F : valeur généralement rapportée en milliers de dollars dans les données de déclaration ; convertir pour affichage, mais conserver la valeur source et son unité.
- Variation de position : comparer les quantités d'actions quand les titres et classes sont comparables. Ne pas conclure à un achat/vente uniquement à partir de la variation de valeur de marché.
- Split : normaliser les quantités historiques avant de calculer les variations lorsque les données nécessaires existent.
- Poids de portefeuille : calculer sur le périmètre du 13F déclaré, pas sur l'ensemble du patrimoine du fonds.
- Convergence : compter les investisseurs uniques vérifiés, pas les lignes ni les gestionnaires liés.
