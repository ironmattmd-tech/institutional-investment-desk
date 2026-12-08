-- Migration 0008 — classification des actualités (INTERPRÉTATION automatique, voir src/sentiment.ts).
ALTER TABLE news ADD COLUMN summary TEXT;
ALTER TABLE news ADD COLUMN direction TEXT;      -- bullish | bearish | neutre
ALTER TABLE news ADD COLUMN impact TEXT;         -- négligeable | significative | importante
ALTER TABLE news ADD COLUMN topic TEXT;
ALTER TABLE news ADD COLUMN rationale TEXT;
ALTER TABLE news ADD COLUMN classifier TEXT;
ALTER TABLE news ADD COLUMN classified_at TEXT;
CREATE INDEX idx_news_unclassified ON news(classified_at, published_at);
