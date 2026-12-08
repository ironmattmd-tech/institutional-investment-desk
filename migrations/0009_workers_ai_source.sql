-- Migration 0009 — source « Workers AI » (classification des actualités, INTERPRÉTATION automatique).
INSERT OR IGNORE INTO sources (id, source_name, source_type, base_url, terms_url, status, publication_lag, notes) VALUES
  ('workers_ai', 'Cloudflare Workers AI — classification des actualités (Llama 3.3 70B)', 'news', 'https://developers.cloudflare.com/workers-ai/', 'https://www.cloudflare.com/service-specific-terms-developer-platform/', 'not_connected', 'Toutes les 20 minutes, actualités les plus récentes d''abord',
   'Sens bullish/bearish/neutre et poids négligeable/significative/importante pour l''action concernée. Interprétation automatique d''un modèle de langage, critères dans src/sentiment.ts ; peut se tromper.');
