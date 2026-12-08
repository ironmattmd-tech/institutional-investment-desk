/**
 * Pertinence d'un article pour une société. Finnhub /company-news renvoie aussi des articles de marché
 * où la société n'est qu'un mot-clé lointain (Bitcoin, « Mag 7 »…). On garde un article seulement si
 * son titre ou son résumé nomme la société (nom nettoyé, ou premier mot distinctif) ou cite son ticker.
 */
const SUFFIXES = /\b(inc|incorporated|corp|corporation|co|company|companies|holdings?|group|ltd|limited|plc|n\.?v|s\.?a|ag|se|lp|llc|class [a-c]|common stock|the|new|del|de)\b\.?/gi;
const GENERIC = new Set(["american", "united", "general", "first", "national", "international", "global", "capital", "financial",
  "southern", "northern", "western", "eastern", "pacific", "atlantic", "energy", "health", "royal", "standard", "applied", "advanced", "digital"]);

const norm = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function matchTerms(name: string, ticker: string): { phrases: string[]; ticker: string } {
  const clean = norm(name).replace(/[,.&'’]/g, " ").replace(SUFFIXES, " ").replace(/\s+/g, " ").trim();
  const words = clean.split(" ").filter(Boolean);
  const phrases = new Set<string>();
  if (clean.length >= 3) phrases.add(clean);
  if (words[0] && words[0].length >= 4 && !GENERIC.has(words[0])) phrases.add(words[0]);
  if (words.length >= 2) phrases.add(`${words[0]} ${words[1]}`);
  return { phrases: [...phrases], ticker: ticker.toUpperCase().replace(/[.-]/g, "[.\\- ]?") };
}

export function newsRelevant(headline: string, summary: string | null | undefined, name: string, ticker: string): boolean {
  const { phrases, ticker: tk } = matchTerms(name, ticker);
  const raw = `${headline} ${summary ?? ""}`;
  const text = norm(raw);
  if (phrases.some((p) => new RegExp(`\\b${escapeRe(p)}\\b`).test(text))) return true;
  // Ticker : « $TICK » toujours ; ticker nu en majuscules seulement s'il fait au moins 3 caractères (évite « ON », « KO » au sens commun).
  if (new RegExp(`\\$${tk}(?![A-Za-z])`).test(raw)) return true;
  return ticker.length >= 3 && new RegExp(`(^|[^A-Za-z$])${tk}(?![A-Za-z])`).test(raw);
}
