-- Variations de cours sur plusieurs horizons (Finnhub /stock/metric, en %, comme change_pct).
ALTER TABLE quotes ADD COLUMN ret_5d REAL;     -- 5 dernières séances
ALTER TABLE quotes ADD COLUMN ret_mtd REAL;    -- depuis le 1er du mois
ALTER TABLE quotes ADD COLUMN ret_ytd REAL;    -- depuis le 1er janvier
ALTER TABLE quotes ADD COLUMN ret_52w REAL;    -- 52 semaines
ALTER TABLE quotes ADD COLUMN returns_retrieved_at TEXT;
