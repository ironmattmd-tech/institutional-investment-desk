-- Migration 0006 — référentiel des titres, fiches sociétés (SEC XBRL), cours, actualités, calendrier de résultats.
-- Les données Finnhub (cours, news, calendrier) sont sous licence d'usage personnel : le Worker ne les sert
-- que lorsque l'accès au site est protégé (voir src/auth.ts).

-- Un CUSIP (9 caractères) déclaré dans les 13F → ticker, FIGI et CIK de l'émetteur.
CREATE TABLE securities (
  cusip          TEXT PRIMARY KEY CHECK (length(cusip) = 9),
  issuer_cusip6  TEXT NOT NULL,
  issuer_name    TEXT NOT NULL,          -- nom tel que déclaré dans les 13F
  ticker         TEXT,                   -- format SEC (BRK-B), NULL si non résolu
  figi           TEXT,
  composite_figi TEXT,
  security_type  TEXT,
  exch_code      TEXT,
  cik            TEXT,                   -- CIK de l'émetteur (10 chiffres) via company_tickers.json SEC
  map_status     TEXT NOT NULL CHECK (map_status IN ('mapped','no_match','error')),
  map_note       TEXT,
  mapped_at      TEXT NOT NULL
);
CREATE INDEX idx_securities_cusip6 ON securities(issuer_cusip6);
CREATE INDEX idx_securities_ticker ON securities(ticker);

-- Une fiche par émetteur suivi (CIK). Les blocs JSON sont calculés par scripts/sync-companies.ts.
CREATE TABLE companies (
  cik                 TEXT PRIMARY KEY CHECK (length(cik) = 10),
  ticker              TEXT NOT NULL,
  name                TEXT NOT NULL,
  issuer_cusip6       TEXT,
  sic                 TEXT,
  sic_description     TEXT,
  is_financial        INTEGER NOT NULL DEFAULT 0,
  fiscal_year_end     TEXT,
  reporting_currency  TEXT,
  taxonomy            TEXT,               -- us-gaap | ifrs-full | NULL
  fundamentals_json   TEXT,               -- séries annuelles + trimestre récent, avec accession et date de dépôt
  metrics_json        TEXT,               -- métriques dérivées (calculated)
  conviction_json     TEXT,               -- détention détaillée par les gérants suivis (dernière période)
  conviction_summary_json TEXT,           -- résumé compact pour le screener
  content_hash        TEXT,               -- évite de réécrire une fiche inchangée (quota d'écriture D1)
  last_filing_accession TEXT,             -- dernier 10-K/10-Q/20-F connu (déclenche le rafraîchissement XBRL)
  facts_retrieved_at  TEXT,
  submissions_retrieved_at TEXT,
  status              TEXT NOT NULL DEFAULT 'ok' CHECK (status IN ('ok','partial','error')),
  status_note         TEXT,
  updated_at          TEXT NOT NULL
);
CREATE UNIQUE INDEX idx_companies_ticker ON companies(ticker);

-- Derniers dépôts de chaque émetteur suivi (8-K, 10-Q, 10-K, 20-F, 6-K, 40-F, DEF 14A).
CREATE TABLE sec_events (
  accession_number TEXT PRIMARY KEY,
  cik           TEXT NOT NULL,
  form          TEXT NOT NULL,
  filing_date   TEXT NOT NULL,
  report_date   TEXT,
  items         TEXT,                     -- items 8-K, ex. "2.02,9.01"
  description   TEXT,
  url           TEXT NOT NULL
);
CREATE INDEX idx_sec_events_cik_date ON sec_events(cik, filing_date);
CREATE INDEX idx_sec_events_date ON sec_events(filing_date);

CREATE TABLE quotes (
  ticker        TEXT PRIMARY KEY,
  price         REAL,
  prev_close    REAL,
  change_pct    REAL,
  quote_time    TEXT,                     -- horodatage du dernier échange selon le fournisseur
  market_cap_usd REAL,
  shares_outstanding REAL,
  currency      TEXT,
  profile_retrieved_at TEXT,
  retrieved_at  TEXT NOT NULL,
  source_id     TEXT NOT NULL REFERENCES sources(id)
);

CREATE TABLE news (
  id            TEXT PRIMARY KEY,         -- finnhub:<id>
  ticker        TEXT NOT NULL,
  published_at  TEXT NOT NULL,
  headline      TEXT NOT NULL,
  publisher     TEXT,
  url           TEXT NOT NULL,
  retrieved_at  TEXT NOT NULL,
  source_id     TEXT NOT NULL REFERENCES sources(id)
);
CREATE INDEX idx_news_ticker_date ON news(ticker, published_at);
CREATE INDEX idx_news_date ON news(published_at);

CREATE TABLE earnings_calendar (
  ticker        TEXT NOT NULL,
  report_date   TEXT NOT NULL,
  hour          TEXT,                     -- bmo | amc | dmh | NULL
  fiscal_quarter INTEGER,
  fiscal_year   INTEGER,
  eps_estimate  REAL,
  revenue_estimate REAL,
  retrieved_at  TEXT NOT NULL,
  source_id     TEXT NOT NULL REFERENCES sources(id),
  PRIMARY KEY (ticker, report_date)
);

UPDATE sources SET notes = 'Fondamentaux annuels et trimestriels extraits de companyfacts (us-gaap, sinon ifrs-full) ; événements depuis submissions. Collecte quotidienne via GitHub Actions.' WHERE id = 'sec_company_facts';
INSERT INTO sources (id, source_name, source_type, base_url, terms_url, status, publication_lag, notes) VALUES
  ('openfigi', 'OpenFIGI (Bloomberg) — correspondance CUSIP → ticker', 'market_data', 'https://api.openfigi.com', 'https://www.openfigi.com/docs/terms-of-service', 'not_connected', 'Référentiel', 'Sans clé : 25 requêtes/min, 10 correspondances par requête'),
  ('finnhub', 'Finnhub — cours, actualités, calendrier de résultats', 'market_data', 'https://finnhub.io/api/v1', 'https://finnhub.io/terms-of-service', 'not_connected', 'Cours : différé selon fournisseur ; collecte quotidienne', 'Offre gratuite, usage personnel : servi uniquement derrière l''accès protégé du desk');
UPDATE sources SET status = 'disabled', notes = 'Remplacé par la source finnhub' WHERE id = 'market_data';
