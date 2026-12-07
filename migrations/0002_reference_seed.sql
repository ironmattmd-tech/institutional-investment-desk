-- Migration 0002 — données de référence (versionnées, reproductibles).
-- Univers repris tel quel de docs/INVESTOR_UNIVERSE_FR.md. AUCUN CIK : chaque déclarant sera
-- relié à ses CIK dans investor_filers uniquement avec preuve EDGAR (incrément 2).

INSERT INTO sources (id, source_name, source_type, base_url, terms_url, status, publication_lag, notes) VALUES
  ('sec_edgar_13f', 'SEC EDGAR — Form 13F', 'regulatory', 'https://data.sec.gov', 'https://www.sec.gov/os/accessing-edgar-data', 'not_connected', 'Dépôt jusqu''à 45 jours après la fin du trimestre', 'Connecteur prévu à l''incrément 2'),
  ('sec_company_facts', 'SEC Company Facts (XBRL)', 'fundamentals', 'https://data.sec.gov/api/xbrl', 'https://www.sec.gov/os/accessing-edgar-data', 'not_connected', 'Selon dépôts 10-K / 10-Q', 'Prévu à l''incrément 4'),
  ('market_data', 'Fournisseur de cours (non sélectionné)', 'market_data', NULL, NULL, 'not_connected', NULL, 'Aucun fournisseur retenu ; comparaison des licences prévue à l''incrément 5'),
  ('manual', 'Saisie manuelle', 'manual', NULL, NULL, 'not_connected', NULL, 'Données saisies par l''analyste, étiquetées manual');

INSERT INTO investors (id, display_name, manager_name, strategy_family, tracking_status, data_status, provenance, notes, created_at, updated_at) VALUES
  ('berkshire-hathaway', 'Berkshire Hathaway', 'Warren Buffett / équipe d''investissement', 'value', 'needs_review', 'manual', 'docs/INVESTOR_UNIVERSE_FR.md', 'CIK non vérifié', '2026-12-07T00:00:00Z', '2026-12-07T00:00:00Z'),
  ('pabrai-investment-funds', 'Pabrai Investment Funds', 'Mohnish Pabrai', 'value', 'needs_review', 'manual', 'docs/INVESTOR_UNIVERSE_FR.md', 'CIK non vérifié', '2026-12-07T00:00:00Z', '2026-12-07T00:00:00Z'),
  ('himalaya-capital', 'Himalaya Capital', 'Li Lu', 'value', 'needs_review', 'manual', 'docs/INVESTOR_UNIVERSE_FR.md', 'CIK non vérifié', '2026-12-07T00:00:00Z', '2026-12-07T00:00:00Z'),
  ('abrams-capital', 'Abrams Capital', 'David Abrams', 'value', 'needs_review', 'manual', 'docs/INVESTOR_UNIVERSE_FR.md', 'CIK non vérifié', '2026-12-07T00:00:00Z', '2026-12-07T00:00:00Z'),
  ('greenlight-capital', 'Greenlight Capital', 'David Einhorn', 'value', 'needs_review', 'manual', 'docs/INVESTOR_UNIVERSE_FR.md', 'CIK non vérifié', '2026-12-07T00:00:00Z', '2026-12-07T00:00:00Z'),
  ('fairholme-capital', 'Fairholme Capital Management', 'Bruce Berkowitz', 'value', 'needs_review', 'manual', 'docs/INVESTOR_UNIVERSE_FR.md', 'CIK non vérifié', '2026-12-07T00:00:00Z', '2026-12-07T00:00:00Z'),
  ('pershing-square', 'Pershing Square Capital Management', 'Bill Ackman', 'activist', 'needs_review', 'manual', 'docs/INVESTOR_UNIVERSE_FR.md', 'CIK non vérifié', '2026-12-07T00:00:00Z', '2026-12-07T00:00:00Z'),
  ('icahn', 'Icahn Enterprises / Icahn Capital', 'Carl Icahn', 'activist', 'needs_review', 'manual', 'docs/INVESTOR_UNIVERSE_FR.md', 'CIK non vérifié', '2026-12-07T00:00:00Z', '2026-12-07T00:00:00Z'),
  ('third-point', 'Third Point', 'Daniel Loeb', 'activist', 'needs_review', 'manual', 'docs/INVESTOR_UNIVERSE_FR.md', 'CIK non vérifié', '2026-12-07T00:00:00Z', '2026-12-07T00:00:00Z'),
  ('trian', 'Trian Fund Management', 'Nelson Peltz', 'activist', 'needs_review', 'manual', 'docs/INVESTOR_UNIVERSE_FR.md', 'CIK non vérifié', '2026-12-07T00:00:00Z', '2026-12-07T00:00:00Z'),
  ('valueact', 'ValueAct Capital', 'ValueAct', 'activist', 'needs_review', 'manual', 'docs/INVESTOR_UNIVERSE_FR.md', 'CIK non vérifié', '2026-12-07T00:00:00Z', '2026-12-07T00:00:00Z'),
  ('starboard-value', 'Starboard Value', 'Jeff Smith', 'activist', 'needs_review', 'manual', 'docs/INVESTOR_UNIVERSE_FR.md', 'CIK non vérifié', '2026-12-07T00:00:00Z', '2026-12-07T00:00:00Z'),
  ('tiger-global', 'Tiger Global Management', 'Chase Coleman', 'growth', 'needs_review', 'manual', 'docs/INVESTOR_UNIVERSE_FR.md', 'CIK non vérifié', '2026-12-07T00:00:00Z', '2026-12-07T00:00:00Z'),
  ('coatue', 'Coatue Management', 'Philippe Laffont', 'growth', 'needs_review', 'manual', 'docs/INVESTOR_UNIVERSE_FR.md', 'CIK non vérifié', '2026-12-07T00:00:00Z', '2026-12-07T00:00:00Z'),
  ('lone-pine', 'Lone Pine Capital', 'Stephen Mandel / équipe', 'growth', 'needs_review', 'manual', 'docs/INVESTOR_UNIVERSE_FR.md', 'CIK non vérifié', '2026-12-07T00:00:00Z', '2026-12-07T00:00:00Z'),
  ('tci', 'TCI Fund Management', 'Chris Hohn', 'growth', 'needs_review', 'manual', 'docs/INVESTOR_UNIVERSE_FR.md', 'CIK non vérifié', '2026-12-07T00:00:00Z', '2026-12-07T00:00:00Z'),
  ('viking-global', 'Viking Global Investors', 'Andreas Halvorsen', 'growth', 'needs_review', 'manual', 'docs/INVESTOR_UNIVERSE_FR.md', 'CIK non vérifié', '2026-12-07T00:00:00Z', '2026-12-07T00:00:00Z'),
  ('maverick-capital', 'Maverick Capital', 'Lee Ainslie', 'growth', 'needs_review', 'manual', 'docs/INVESTOR_UNIVERSE_FR.md', 'CIK non vérifié', '2026-12-07T00:00:00Z', '2026-12-07T00:00:00Z'),
  ('duquesne-family-office', 'Duquesne Family Office', 'Stanley Druckenmiller', 'macro_global', 'needs_review', 'manual', 'docs/INVESTOR_UNIVERSE_FR.md', 'CIK non vérifié', '2026-12-07T00:00:00Z', '2026-12-07T00:00:00Z'),
  ('bridgewater', 'Bridgewater Associates', 'Ray Dalio / équipe', 'macro_global', 'needs_review', 'manual', 'docs/INVESTOR_UNIVERSE_FR.md', 'CIK non vérifié', '2026-12-07T00:00:00Z', '2026-12-07T00:00:00Z'),
  ('appaloosa', 'Appaloosa Management', 'David Tepper', 'macro_global', 'needs_review', 'manual', 'docs/INVESTOR_UNIVERSE_FR.md', 'CIK non vérifié', '2026-12-07T00:00:00Z', '2026-12-07T00:00:00Z'),
  ('tudor', 'Tudor Investment Corporation', 'Paul Tudor Jones', 'macro_global', 'needs_review', 'manual', 'docs/INVESTOR_UNIVERSE_FR.md', 'CIK non vérifié', '2026-12-07T00:00:00Z', '2026-12-07T00:00:00Z'),
  ('caxton', 'Caxton Associates', 'Andrew Law / équipe', 'macro_global', 'needs_review', 'manual', 'docs/INVESTOR_UNIVERSE_FR.md', 'CIK non vérifié', '2026-12-07T00:00:00Z', '2026-12-07T00:00:00Z'),
  ('brevan-howard', 'Brevan Howard', 'équipe de gestion', 'macro_global', 'needs_review', 'manual', 'docs/INVESTOR_UNIVERSE_FR.md', 'CIK non vérifié', '2026-12-07T00:00:00Z', '2026-12-07T00:00:00Z'),
  ('scion', 'Scion Asset Management', 'Michael Burry', 'contrarian_deep_value', 'needs_review', 'manual', 'docs/INVESTOR_UNIVERSE_FR.md', 'CIK non vérifié', '2026-12-07T00:00:00Z', '2026-12-07T00:00:00Z'),
  ('baupost', 'Baupost Group', 'Seth Klarman', 'contrarian_deep_value', 'needs_review', 'manual', 'docs/INVESTOR_UNIVERSE_FR.md', 'CIK non vérifié', '2026-12-07T00:00:00Z', '2026-12-07T00:00:00Z'),
  ('oaktree', 'Oaktree Capital Management', 'Howard Marks / équipe', 'contrarian_deep_value', 'needs_review', 'manual', 'docs/INVESTOR_UNIVERSE_FR.md', 'CIK non vérifié', '2026-12-07T00:00:00Z', '2026-12-07T00:00:00Z'),
  ('southeastern', 'Southeastern Asset Management', 'Mason Hawkins', 'contrarian_deep_value', 'needs_review', 'manual', 'docs/INVESTOR_UNIVERSE_FR.md', 'CIK non vérifié', '2026-12-07T00:00:00Z', '2026-12-07T00:00:00Z'),
  ('harris-associates', 'Harris Associates', 'équipe / philosophie Oakmark', 'contrarian_deep_value', 'needs_review', 'manual', 'docs/INVESTOR_UNIVERSE_FR.md', 'CIK non vérifié', '2026-12-07T00:00:00Z', '2026-12-07T00:00:00Z'),
  ('third-avenue', 'Third Avenue Management', 'équipe', 'contrarian_deep_value', 'needs_review', 'manual', 'docs/INVESTOR_UNIVERSE_FR.md', 'CIK non vérifié', '2026-12-07T00:00:00Z', '2026-12-07T00:00:00Z');
