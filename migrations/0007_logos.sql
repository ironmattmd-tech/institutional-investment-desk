-- Logos des sociétés (Finnhub /stock/profile2, champ logo) : identification visuelle dans le desk.
ALTER TABLE quotes ADD COLUMN logo_url TEXT;
ALTER TABLE quotes ADD COLUMN web_url TEXT;
