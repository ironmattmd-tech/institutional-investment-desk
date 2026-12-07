-- Migration 0004 — documents sources des dépôts et index de lecture.
ALTER TABLE filings ADD COLUMN primary_doc_url TEXT;
ALTER TABLE filings ADD COLUMN info_table_url TEXT;
ALTER TABLE filings ADD COLUMN total_check TEXT;      -- JSON {sum, declared, ok}
ALTER TABLE filings ADD COLUMN filing_manager_name TEXT;
CREATE INDEX idx_filings_investor_period ON filings(investor_id, report_period);
CREATE INDEX idx_holdings_filing ON holdings(filing_id);
