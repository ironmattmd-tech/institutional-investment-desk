/** Sonde (lecture seule) : structure d'un Schedule 13D XML et d'un N-CSR, pour écrire les extracteurs. */
import { createSecClient } from "../src/sec/client.ts";
const sec = createSecClient({ userAgent: process.env.SEC_USER_AGENT ?? "" });
const strip = (h: string) => h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/&#8217;|&rsquo;/g, "'").replace(/\s+/g, " ");
const x = await sec.getText("https://www.sec.gov/Archives/edgar/data/1517137/000119380526001521/primary_doc.xml");
console.log("=== 13D XML (", x.length, ")\n", x.slice(0, 2500).replace(/\n\s*/g, "\n"));
const tags = [...new Set([...x.matchAll(/<([a-zA-Z0-9:]+)[ >]/g)].map((m) => m[1]))]; console.log("TAGS", tags.join(" "));
for (const [n, u] of [["sequoia", "https://www.sec.gov/Archives/edgar/data/89043/000119312526074946/d76890dncsr.htm"], ["oakmark", "https://www.sec.gov/Archives/edgar/data/872323/000110465926131551/tm2627551d1_ncsr.htm"], ["fairholme", "https://www.sec.gov/Archives/edgar/data/1096344/000119312526034712/d812198dncsr.htm"], ["thirdavenue", "https://www.sec.gov/Archives/edgar/data/1031661/000119312526000382/d19602dncsr.htm"]]) {
  const t = strip(await sec.getText(u));
  const hits = ["Dear ", "Letter to", "Shareholder Letter", "Management's Discussion", "Management Discussion", "Portfolio Manager", "Schedule of Investments", "Item 7", "Item 2"].map((k) => `${k}@${t.indexOf(k)}`);
  console.log(`=== ${n} len=${t.length} ${hits.join(" ")}`);
  const i = Math.max(0, t.search(/Dear (Fellow |)(Share|Stock)holder|Letter to (Our )?Shareholders|Management'?s? Discussion/i));
  console.log(t.slice(i, i + 1500));
}
