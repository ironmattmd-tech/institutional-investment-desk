-- Migration 0001 — schéma de base (référentiels, 13F, journal de synchronisation)
-- Toutes les dates sont stockées en ISO 8601 (TEXT), UTC.

CREATE TABLE sources (
  id            TEXT PRIMARY KEY,
  source_name   TEXT NOT NULL,
  source_type   TEXT NOT NULL CHECK (source_type IN ('regulatory','market_data','fundamentals','news','manual')),
  base_url      TEXT,
  terms_url     TEXT,
  -- état de connexion déclaré : un connecteur n'est 'connected' que lorsqu'il est implémenté et testé
  status        TEXT NOT NULL DEFAULT 'not_connected' CHECK (status IN ('not_connected','connected','disabled')),
  publication_lag TEXT,
  notes         TEXT
);

CREATE TABLE investors (
  id                   TEXT PRIMARY KEY,
  display_name         TEXT NOT NULL,
  legal_name           TEXT,
  manager_name         TEXT,
  strategy_family      TEXT NOT NULL CHECK (strategy_family IN ('value','activist','growth','macro_global','contrarian_deep_value')),
  strategy_description TEXT,
  website_url          TEXT,
  tracking_status      TEXT NOT NULL DEFAULT 'needs_review'
                       CHECK (tracking_status IN ('verified','needs_review','no_13f','inactive','ambiguous')),
  data_status          TEXT NOT NULL DEFAULT 'manual'
                       CHECK (data_status IN ('reported','calculated','estimated','manual','demo')),
  provenance           TEXT,
  notes                TEXT,
  created_at           TEXT NOT NULL,
  updated_at           TEXT NOT NULL
);

-- Un investisseur du référentiel peut déposer via plusieurs entités (CIK).
-- Un CIK n'est inséré qu'avec une preuve (URL EDGAR) et une date de vérification.
CREATE TABLE investor_filers (
  cik                     TEXT PRIMARY KEY CHECK (length(cik) = 10 AND cik GLOB '[0-9]*'),
  investor_id             TEXT NOT NULL REFERENCES investors(id),
  legal_name              TEXT NOT NULL,
  role                    TEXT NOT NULL DEFAULT 'primary' CHECK (role IN ('primary','affiliate','sub_adviser')),
  verification_status     TEXT NOT NULL DEFAULT 'needs_review'
                          CHECK (verification_status IN ('verified','needs_review','ambiguous','inactive')),
  verification_source_url TEXT,
  verified_at             TEXT,
  notes                   TEXT,
  CHECK (verification_status <> 'verified' OR (verification_source_url IS NOT NULL AND verified_at IS NOT NULL))
);
CREATE INDEX idx_investor_filers_investor ON investor_filers(investor_id);

CREATE TABLE filings (
  id                TEXT PRIMARY KEY,
  investor_id       TEXT REFERENCES investors(id),
  cik               TEXT NOT NULL,
  accession_number  TEXT NOT NULL UNIQUE,
  form_type         TEXT NOT NULL CHECK (form_type IN ('13F-HR','13F-HR/A','13F-NT','13F-NT/A')),
  filing_date       TEXT NOT NULL,
  report_period     TEXT NOT NULL,
  is_amendment      INTEGER NOT NULL DEFAULT 0,
  amendment_type    TEXT CHECK (amendment_type IS NULL OR amendment_type IN ('RESTATEMENT','NEW HOLDINGS')),
  amendment_number  TEXT,
  report_type       TEXT,
  table_value_total REAL,
  table_entry_total INTEGER,
  value_unit        TEXT CHECK (value_unit IS NULL OR value_unit IN ('USD','USD_THOUSANDS')),
  source_id         TEXT NOT NULL REFERENCES sources(id),
  source_url        TEXT NOT NULL,
  retrieved_at      TEXT NOT NULL,
  parse_status      TEXT NOT NULL DEFAULT 'pending' CHECK (parse_status IN ('pending','parsed','error','skipped')),
  parse_error       TEXT
);
CREATE INDEX idx_filings_cik_period ON filings(cik, report_period);

CREATE TABLE holdings (
  id                    TEXT PRIMARY KEY,
  filing_id             TEXT NOT NULL REFERENCES filings(id),
  cusip                 TEXT NOT NULL,
  figi                  TEXT,
  issuer_name           TEXT NOT NULL,
  class_title           TEXT,
  value_reported        REAL,            -- valeur telle que déposée, jamais convertie
  value_unit            TEXT NOT NULL CHECK (value_unit IN ('USD','USD_THOUSANDS')),
  shares_or_principal   REAL,
  share_type            TEXT CHECK (share_type IS NULL OR share_type IN ('SH','PRN')),
  put_call              TEXT CHECK (put_call IS NULL OR put_call IN ('PUT','CALL')),
  investment_discretion TEXT,
  other_manager         TEXT,
  voting_sole           REAL,
  voting_shared         REAL,
  voting_none           REAL,
  source_row_hash       TEXT NOT NULL,
  UNIQUE (filing_id, source_row_hash)
);
CREATE INDEX idx_holdings_cusip ON holdings(cusip);

CREATE TABLE sync_runs (
  id               TEXT PRIMARY KEY,
  source_id        TEXT NOT NULL REFERENCES sources(id),
  job_name         TEXT NOT NULL,
  started_at       TEXT NOT NULL,
  finished_at      TEXT,
  status           TEXT NOT NULL CHECK (status IN ('running','success','partial','error')),
  source_period    TEXT,
  records_seen     INTEGER,
  records_inserted INTEGER,
  records_updated  INTEGER,
  error_message    TEXT
);
CREATE INDEX idx_sync_runs_source ON sync_runs(source_id, started_at);
