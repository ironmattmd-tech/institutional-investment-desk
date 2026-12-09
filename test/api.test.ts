import { describe, expect, it } from "vitest";
import { call, testEnv } from "./helpers";
import { qualityOf, STALE_AFTER_HOURS } from "../src/routes/dataStatus";

describe("GET /api/v1/health", () => {
  it("répond 200 avec une base migrée", async () => {
    const res = await call("/api/v1/health");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json<any>();
    expect(body.status).toBe("ok");
    expect(body.version).toBe("0.21.0");
    expect(body.checks.database).toMatchObject({ ok: true, migrated: true });
  });

  it("répond 503 et expose l'erreur si la base est inaccessible", async () => {
    const { health } = await import("../src/routes/health");
    const broken = { ...testEnv, DB: { prepare: () => ({ first: () => Promise.reject(new Error("D1 indisponible")) }) } };
    const res = await health(broken as any);
    expect(res.status).toBe(503);
    const body = await res.json<any>();
    expect(body.status).toBe("degraded");
    expect(body.checks.database.error).toBe("D1 indisponible");
  });
});

describe("GET /api/v1/data-status", () => {
  it("décrit honnêtement l'état initial : aucune source connectée, aucune donnée", async () => {
    const res = await call("/api/v1/data-status");
    expect(res.status).toBe(200);
    const body = await res.json<any>();
    expect(body.connected_sources).toBe(0);
    expect(body.sources.map((s: any) => s.id)).toEqual(["finnhub", "manual", "market_data", "openfigi", "sec_company_facts", "sec_edgar_13f", "sec_manager_docs", "workers_ai"]);
    for (const s of body.sources) {
      expect(s.quality_status).toBe("missing");
      expect(s.last_attempt_at).toBeNull();
      expect(s.last_success_at).toBeNull();
      expect(s.source_period).toBeNull();
    }
    expect(body.investors.total).toBe(37);
    expect(body.investors.by_tracking_status).toEqual({ verified: 36, inactive: 1 });
    expect(body.sec_filers).toMatchObject({ total: 40, verified: 36 });
    expect(body.filings.total).toBe(0);
    expect(body.holdings.total).toBe(0);
  });

  it("reflète la dernière tentative, le dernier succès et la période source", async () => {
    await testEnv.DB.batch([
      testEnv.DB.prepare("UPDATE sources SET status='connected' WHERE id='sec_edgar_13f'"),
      testEnv.DB.prepare(
        "INSERT INTO sync_runs (id, source_id, job_name, started_at, finished_at, status, source_period) VALUES (?,?,?,?,?,?,?)",
      ).bind("r1", "sec_edgar_13f", "sec_13f_poll", "2026-12-06T10:00:00Z", "2026-12-06T10:01:00Z", "success", "2026-09-30"),
      testEnv.DB.prepare(
        "INSERT INTO sync_runs (id, source_id, job_name, started_at, finished_at, status, error_message) VALUES (?,?,?,?,?,?,?)",
      ).bind("r2", "sec_edgar_13f", "sec_13f_poll", "2026-12-07T10:00:00Z", "2026-12-07T10:00:05Z", "error", "HTTP 429"),
    ]);
    const body = await (await call("/api/v1/data-status")).json<any>();
    const sec = body.sources.find((s: any) => s.id === "sec_edgar_13f");
    expect(body.connected_sources).toBe(1);
    expect(sec).toMatchObject({
      connection_status: "connected",
      last_attempt_at: "2026-12-07T10:00:00Z",
      last_attempt_status: "error",
      last_success_at: "2026-12-06T10:01:00Z",
      source_period: "2026-09-30",
      last_error: "HTTP 429",
      quality_status: "error",
    });
  });
});

describe("qualityOf", () => {
  const base = {
    id: "x", source_name: "x", source_type: "regulatory", status: "connected", publication_lag: null,
    base_url: null, terms_url: null, notes: null, last_attempt_at: "2026-12-07T00:00:00Z",
    last_attempt_status: "success", last_error: null, last_success_at: "2026-12-07T00:00:00Z", source_period: null,
  };
  const now = new Date("2026-12-07T12:00:00Z");
  it("valid / stale / warning / missing", () => {
    expect(qualityOf(base, now).quality_status).toBe("valid");
    const old = new Date(Date.parse(base.last_success_at) + (STALE_AFTER_HOURS + 1) * 3_600_000);
    expect(qualityOf(base, old).quality_status).toBe("stale");
    expect(qualityOf({ ...base, last_attempt_status: "partial" }, now).quality_status).toBe("warning");
    expect(qualityOf({ ...base, last_success_at: null, last_attempt_status: "running" }, now).quality_status).toBe("missing");
    expect(qualityOf({ ...base, status: "not_connected" }, now).quality_status).toBe("missing");
  });
});

describe("GET /api/v1/investors", () => {
  it("renvoie l'univers suivi (32 gérants), avec déclarants et preuves", async () => {
    const body = await (await call("/api/v1/investors")).json<any>();
    expect(body.scope).toBe("universe");
    expect(body.count).toBe(32);
    const ids = body.investors.map((i: any) => i.id);
    for (const out of ["scion", "bridgewater", "tudor", "caxton", "brevan-howard"]) expect(ids).not.toContain(out);
    for (const inv of body.investors) {
      const primary = inv.sec_filers.filter((f: any) => f.role === "primary" && f.verification_status === "verified");
      expect(primary.length, inv.id).toBe(1);
      expect(primary[0].verification_source_url).toMatch(/^https:\/\/data\.sec\.gov\/submissions\/CIK\d{10}\.json$/);
    }
    const gl = body.investors.find((i: any) => i.id === "greenlight-capital");
    expect(gl.sec_filers.find((f: any) => f.role === "primary").legal_name).toBe("DME Capital Management, LP");
  });
  it("include=all renvoie aussi les exclus, avec la raison", async () => {
    const body = await (await call("/api/v1/investors?include=all")).json<any>();
    expect(body.count).toBe(37);
    const scion = body.investors.find((i: any) => i.id === "scion");
    expect(scion.in_universe).toBe(false);
    expect(scion.universe_note).toMatch(/enregistrement SEC/);
  });
});

describe("routage", () => {
  it("404 JSON sur route API inconnue", async () => {
    const res = await call("/api/v1/nope");
    expect(res.status).toBe(404);
    expect((await res.json<any>()).error.code).toBe("not_found");
  });
  it("405 sur méthode non autorisée", async () => {
    const res = await call("/api/v1/health", { method: "POST" });
    expect(res.status).toBe(405);
    expect(res.headers.get("allow")).toBe("GET, HEAD");
  });
  it("sert le front statique hors /api", async () => {
    const res = await call("/");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("INSTITUTIONAL");
  });
});
