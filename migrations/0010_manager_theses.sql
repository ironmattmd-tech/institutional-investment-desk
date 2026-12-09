-- Migration 0010 — documents publiés par les gérants (SEC) et thèses extraites (INTERPRÉTATION automatique).
CREATE TABLE manager_docs (
  id            TEXT PRIMARY KEY,          -- numéro d'accession SEC
  investor_id   TEXT NOT NULL REFERENCES investors(id),
  kind          TEXT NOT NULL CHECK (kind IN ('13d','ncsr','letter')),
  form_type     TEXT,
  title         TEXT,
  url           TEXT NOT NULL,             -- document lisible (page SEC)
  filed_at      TEXT NOT NULL,
  event_date    TEXT,
  issuer_name   TEXT,                      -- 13D : société visée
  issuer_cusip  TEXT,
  body          TEXT,                      -- texte utile (Item 4 du 13D, discussion du gérant du N-CSR)
  retrieved_at  TEXT NOT NULL,
  extracted_at  TEXT,
  extract_error TEXT
);
CREATE INDEX idx_mdocs_pending ON manager_docs(extracted_at, filed_at);
CREATE INDEX idx_mdocs_investor ON manager_docs(investor_id, filed_at);

CREATE TABLE theses (
  id          TEXT PRIMARY KEY,
  doc_id      TEXT NOT NULL REFERENCES manager_docs(id),
  investor_id TEXT NOT NULL REFERENCES investors(id),
  ticker      TEXT,                        -- NULL si la société n'est pas dans l'univers suivi
  company     TEXT NOT NULL,
  stance      TEXT NOT NULL,               -- achat | renforcement | allègement | vente | conservation | activisme | mention
  summary     TEXT NOT NULL,               -- résumé en français (interprétation du modèle)
  quote       TEXT,                        -- courte citation exacte du document
  filed_at    TEXT NOT NULL,
  classifier  TEXT NOT NULL,
  created_at  TEXT NOT NULL
);
CREATE INDEX idx_theses_ticker ON theses(ticker, filed_at);
CREATE INDEX idx_theses_investor ON theses(investor_id, filed_at);

INSERT OR IGNORE INTO sources (id, source_name, source_type, base_url, terms_url, status, publication_lag, notes) VALUES
  ('sec_manager_docs', 'SEC EDGAR — Schedule 13D et rapports N-CSR des gérants', 'regulatory', 'https://www.sec.gov/edgar', 'https://www.sec.gov/os/accessing-edgar-data', 'not_connected', '13D : 10 jours après le franchissement ; N-CSR : 70 jours après la fin de l''exercice',
   'Intentions déclarées (Item 4 des 13D) et discussion des gérants (N-CSR). Les thèses affichées sont résumées automatiquement par un modèle de langage, avec citation et lien vers le document.');
