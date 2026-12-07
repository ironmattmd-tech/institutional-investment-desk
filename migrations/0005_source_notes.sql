-- Migration 0005 — note de source à jour.
UPDATE sources SET notes = 'Collecte automatique quotidienne (GitHub Actions → D1) des 13F-HR et 13F-HR/A des déclarants vérifiés.' WHERE id = 'sec_edgar_13f';
