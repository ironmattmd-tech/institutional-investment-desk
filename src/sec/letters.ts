/**
 * Extraction du texte utile des documents de gérants déposés à la SEC :
 * - Schedule 13D (format XML depuis fin 2024, HTML avant) : société visée, CUSIP, Item 4 « Purpose of Transaction » ;
 * - N-CSR : sections « Management's Discussion of Fund Performance » (commentaire du gérant).
 */

export const decode = (s: string) => s
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;|&rsquo;|&lsquo;/g, "'").replace(/&ldquo;|&rdquo;/g, '"')
  .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[   ]/g, " ");

export const htmlToText = (h: string) =>
  decode(h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<ix:header[\s\S]*?<\/ix:header>/gi, " ").replace(/<(br|p|div|tr|li|h\d)[^>]*>/gi, "\n").replace(/<[^>]+>/g, " "))
    .replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();

const tag = (x: string, name: string) => { const m = x.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`)); return m ? decode(m[1].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim() : null; };

export interface Doc13D { issuer_name: string | null; issuer_cusip: string | null; event_date: string | null; purpose: string | null }

export function parse13DXml(x: string): Doc13D {
  const item4 = x.match(/<item4>([\s\S]*?)<\/item4>/)?.[1] ?? "";
  const d = tag(x, "dateOfEvent"); const iso = d && /^(\d{2})\/(\d{2})\/(\d{4})$/.test(d) ? d.replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, "$3-$1-$2") : d;
  return { issuer_name: tag(x, "issuerName"), issuer_cusip: tag(x, "issuerCusipNumber"), event_date: iso, purpose: tag(item4, "transactionPurpose") };
}

/** Ancien format HTML : texte entre « Item 4 » et « Item 5 ». */
export function parse13DHtml(h: string): Doc13D {
  const t = htmlToText(h).replace(/\n/g, " ");
  const m = t.match(/Item\s*4\.?\s*(?:\.|:)?\s*Purpose of (?:the )?Transaction\.?([\s\S]*?)Item\s*5\b/i);
  const cusip = t.match(/CUSIP (?:No\.|Number)?:?\s*([0-9A-Z]{9}|[0-9A-Z]{6}\s?[0-9A-Z]{2}\s?[0-9A-Z])/i)?.[1]?.replace(/\s/g, "") ?? null;
  return { issuer_name: null, issuer_cusip: cusip, event_date: null, purpose: m ? m[1].trim() : null };
}

/** Commentaires de gérant d'un N-CSR : chaque section « Management's Discussion of Fund Performance », bornée. */
export function ncsrDiscussion(h: string, maxPerSection = 5000, maxTotal = 36000): string | null {
  const t = htmlToText(h).replace(/\n/g, " ");
  const re = /Management'?s? Discussion of (?:Fund )?Performance/gi; const out: string[] = []; let m: RegExpExecArray | null; let last = -1e9;
  while ((m = re.exec(t)) && out.join("").length < maxTotal) {
    if (m.index - last < 1500) continue; // titre répété (table des matières)
    last = m.index;
    // Nom du fonds : derniers mots avant la section (souvent « Oakmark Select Fund … »).
    const before = t.slice(Math.max(0, m.index - 300), m.index).replace(/\s+/g, " ");
    const fund = before.match(/([A-Z][A-Za-z&.'\- ]{2,60}(?:Fund|Trust|Portfolio))[^A-Za-z]*(?:Investor|Institutional|Advisor|Class|R6|$)/)?.[1]?.trim();
    const seg = t.slice(m.index, m.index + maxPerSection);
    out.push(`[${fund ?? "Fonds"}] ${seg}`);
  }
  return out.length ? out.join("\n\n").slice(0, maxTotal) : null;
}
