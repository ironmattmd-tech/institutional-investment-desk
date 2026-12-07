import { describe, expect, it } from "vitest";
import { assertUserAgent, createSecClient, SecHttpError } from "../src/sec/client";
import { filingIndexUrl, normName, padCik, parseSubmissions, submissionsUrl } from "../src/sec/submissions";

// Réponse SYNTHÉTIQUE au format documenté de data.sec.gov/submissions (identifiants fictifs).
const synthetic = {
  cik: "123",
  name: "FICTIF CAPITAL LP",
  formerNames: [{ name: "FICTIF OLD NAME LLC" }],
  filings: {
    recent: {
      accessionNumber: ["0000000000-26-000003", "0000000000-26-000002", "0000000000-25-000009", "0000000000-25-000001"],
      form: ["4", "13F-HR/A", "13F-HR", "13F-NT"],
      filingDate: ["2026-11-20", "2026-11-18", "2025-11-14", "2025-02-14"],
      reportDate: ["", "2026-09-30", "2025-09-30", ""],
      primaryDocument: ["x.xml", "primary_doc.xml", "primary_doc.xml", ""],
    },
    files: [{ name: "CIK0000000123-submissions-001.json" }],
  },
};

describe("submissions SEC", () => {
  it("padCik / URLs", () => {
    expect(padCik(1067983)).toBe("0001067983");
    expect(padCik("0001067983")).toBe("0001067983");
    expect(() => padCik("")).toThrow();
    expect(submissionsUrl("123")).toBe("https://data.sec.gov/submissions/CIK0000000123.json");
    expect(filingIndexUrl("0000000123", "0000000000-26-000002")).toBe(
      "https://www.sec.gov/Archives/edgar/data/123/000000000026000002/0000000000-26-000002-index.html",
    );
  });

  it("extrait uniquement les formulaires 13F, triés du plus récent au plus ancien", () => {
    const s = parseSubmissions(synthetic, "123");
    expect(s.cik).toBe("0000000123");
    expect(s.entity_name).toBe("FICTIF CAPITAL LP");
    expect(s.filings_13f.map((f) => f.form_type)).toEqual(["13F-HR/A", "13F-HR", "13F-NT"]);
    expect(s.filings_13f[0]).toMatchObject({ accession_number: "0000000000-26-000002", report_period: "2026-09-30" });
    expect(s.has_older_pages).toBe(true);
  });

  it("n'invente pas de période : null si absente", () => {
    const nt = parseSubmissions(synthetic).filings_13f.find((f) => f.form_type === "13F-NT")!;
    expect(nt.report_period).toBeNull();
  });

  it("rejette une réponse dont le CIK ne correspond pas, ou malformée", () => {
    expect(() => parseSubmissions(synthetic, "999")).toThrow(/différent/);
    expect(() => parseSubmissions({ cik: "1" })).toThrow(/filings.recent/);
    const bad = structuredClone(synthetic);
    bad.filings.recent.form.pop();
    expect(() => parseSubmissions(bad)).toThrow(/incohérente/);
  });

  it("normName ignore ponctuation et formes juridiques", () => {
    expect(normName("Pershing Square Capital Management, L.P.")).toBe(normName("PERSHING SQUARE CAPITAL MANAGEMENT LP"));
    expect(normName("BAUPOST GROUP LLC/MA")).toBe(normName("Baupost Group, L.L.C."));
    expect(normName("HARRIS ASSOCIATES L P")).toBe(normName("Harris Associates, L.P."));
  });
});

describe("client SEC", () => {
  it("exige un User-Agent avec e-mail", () => {
    expect(() => assertUserAgent("")).toThrow();
    expect(() => assertUserAgent("MonProjet")).toThrow();
    expect(assertUserAgent(" Desk contact@example.com ")).toBe("Desk contact@example.com");
  });

  it("envoie le User-Agent, réessaie sur 429 puis réussit", async () => {
    const seen: (string | null)[] = [];
    const sleeps: number[] = [];
    const responses = [new Response("", { status: 429, headers: { "retry-after": "2" } }), new Response('{"ok":1}')];
    const sec = createSecClient({
      userAgent: "Desk contact@example.com",
      fetchImpl: (async (_u: string, init?: RequestInit) => {
        seen.push(new Headers(init?.headers).get("user-agent"));
        return responses.shift()!;
      }) as typeof fetch,
      sleep: async (ms) => void sleeps.push(ms),
    });
    expect(await sec.getJson("https://data.sec.gov/x")).toEqual({ ok: 1 });
    expect(seen).toEqual(["Desk contact@example.com", "Desk contact@example.com"]);
    expect(sleeps).toContain(2000); // Retry-After respecté
  });

  it("ne réessaie pas une 404 et expose le statut", async () => {
    let calls = 0;
    const sec = createSecClient({
      userAgent: "Desk contact@example.com",
      fetchImpl: (async () => (calls++, new Response("", { status: 404 }))) as unknown as typeof fetch,
      sleep: async () => {},
    });
    await expect(sec.getText("https://data.sec.gov/y")).rejects.toBeInstanceOf(SecHttpError);
    expect(calls).toBe(1);
  });

  it("abandonne après le nombre maximal de tentatives", async () => {
    let calls = 0;
    const sec = createSecClient({
      userAgent: "Desk contact@example.com",
      maxAttempts: 3,
      fetchImpl: (async () => (calls++, new Response("", { status: 503 }))) as unknown as typeof fetch,
      sleep: async () => {},
    });
    await expect(sec.getText("https://data.sec.gov/z")).rejects.toThrow(/3 tentative/);
    expect(calls).toBe(3);
  });
});

describe("cik_candidates.json", async () => {
  // Fichier importé à la compilation (pas d'accès disque dans le runtime Workers).
  const data = (await import("../data/cik_candidates.json")).default as { candidates: { investor_id: string; cik: string; evidence_url: string; status: string }[] };
  it("chaque candidat a un CIK à 10 chiffres, une preuve sec.gov et le statut candidate", () => {
    for (const c of data.candidates) {
      expect(c.cik).toMatch(/^\d{10}$/);
      expect(c.evidence_url).toMatch(/^https:\/\/(www\.)?sec\.gov\//);
      expect(c.status).toBe("candidate");
    }
  });
  it("couvre les 37 investisseurs (référentiel + ajouts), sans CIK en double", () => {
    expect(new Set(data.candidates.map((c) => c.investor_id)).size).toBe(37);
    expect(new Set(data.candidates.map((c) => c.cik)).size).toBe(data.candidates.length);
  });
});
