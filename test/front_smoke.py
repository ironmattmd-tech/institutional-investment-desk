"""Test fumée du front (import 13F local) — données SYNTHÉTIQUES, identifiants fictifs.
Prérequis : `npx wrangler dev --port 8787` lancé. Usage : python3 test/front_smoke.py
Vérifie : unité selon la date de dépôt, exclusion des options dans Smart Money,
valeur illisible signalée « incomplet » et non comptée à zéro, absence d'erreur JS."""
import asyncio, sys
from playwright.async_api import async_playwright

SUB = "ACCESSION_NUMBER\tFILING_DATE\tSUBMISSIONTYPE\tCIK\tPERIODOFREPORT\n" \
      "TEST-A\t14-NOV-2024\t13F-HR\t1\t30-SEP-2024\n" \
      "TEST-B\t14-NOV-2022\t13F-HR\t2\t30-SEP-2022\n"
COV = "ACCESSION_NUMBER\tFILINGMANAGER_NAME\tREPORTTYPE\tAMENDMENTTYPE\n" \
      "TEST-A\tFICTIF MANAGER A\t13F HOLDINGS REPORT\t\nTEST-B\tFICTIF MANAGER B\t13F HOLDINGS REPORT\t\n"
INF = "ACCESSION_NUMBER\tNAMEOFISSUER\tTITLEOFCLASS\tCUSIP\tVALUE\tSSHPRNAMT\tSSHPRNAMTTYPE\tPUTCALL\n" \
      "TEST-A\tFICTIF CORP\tCOM\tTEST00001\t5000\t100\tSH\t\n" \
      "TEST-A\tFICTIF CORP\tCOM\tTEST00001\t999\t10\tSH\tPut\n" \
      "TEST-A\tFICTIF TWO\tCOM\tTEST00002\tn/a\t50\tSH\t\n" \
      "TEST-B\tFICTIF CORP\tCOM\tTEST00001\t7\t70\tSH\t\n" \
      "TEST-B\tFICTIF TWO\tCOM\tTEST00002\t3\t30\tSH\t\n"

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(); pg = await b.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.goto("http://localhost:8787/"); await pg.click("button[data-view=investors]")
        for sel, txt in (("#submissionFile", SUB), ("#coverFile", COV), ("#infoFile", INF)):
            await pg.set_input_files(sel, files=[{"name": sel[1:] + ".tsv", "mimeType": "text/plain", "buffer": txt.encode()}])
        await pg.click("#importSecBtn"); await pg.wait_for_selector(".mapSelect")
        sels = pg.locator(".mapSelect")
        await sels.nth(0).select_option("scion"); await sels.nth(1).select_option("baupost")
        await pg.click("#applyMapping"); await pg.click("button[data-view=smart]")
        await pg.select_option("#smartMin", "1")
        txt = await pg.inner_text("#smartResults")
        await b.close()
    checks = {
        "FICTIF CORP = 5 000 $ (2024, dollars) + 7 000 $ (2022, milliers)": "$12,000" in txt,
        "FICTIF TWO = 3 000 $ (2022) + valeur illisible non comptée": "$3,000" in txt,
        "put exclu (sinon 12 999 $)": "$12,999" not in txt,
        "valeur illisible signalée": "incomplet" in txt,
        "avertissement périodes différentes": "pas tous sur la même période" in txt,
        "aucune erreur JS": not errs,
    }
    for k, v in checks.items(): print(("OK  " if v else "ÉCHEC ") + k)
    if errs: print(errs)
    if not all(checks.values()): print(txt)
    sys.exit(0 if all(checks.values()) else 1)

asyncio.run(main())
