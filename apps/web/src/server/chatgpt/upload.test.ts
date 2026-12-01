import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { PLAN_USAGE_SCOPE } from "./constants";
import type { Credentials } from "./credentials";
import { checkUploadedCredentials, installCredentials } from "./upload";

const HOST = "urn:uuid:123e4567-e89b-42d3-a456-426614174000";

function credentials(overrides: Partial<Credentials> = {}): Credentials {
  return {
    version: 1,
    email: null,
    issuer: "https://auth.openai.com",
    subject: "sujet-de-test",
    client_id: "client-de-test",
    ext_agent_host_id: HOST,
    id_token: null,
    access_token: "jeton-acces-de-test",
    refresh_token: "jeton-renouvellement-de-test",
    token_type: "Bearer",
    expires_in: 3600,
    expires_at: "2026-12-01T13:00:00.000Z",
    earliest_refresh_at: null,
    scopes: ["openid", "offline_access", PLAN_USAGE_SCOPE],
    saved_at: "2026-12-01T12:00:00.000Z",
    ...overrides,
  };
}

const check = (value: unknown, host = HOST) =>
  checkUploadedCredentials(typeof value === "string" ? value : JSON.stringify(value), host);

describe("téléversement des identifiants ChatGPT (VPS)", () => {
  it("accepte un fichier créé pour cet hôte", () => {
    expect(check(credentials())).toEqual({ ok: true, credentials: credentials() });
  });

  it("refuse un fichier créé pour un autre hôte (jamais l'identifiant du laptop)", () => {
    const result = check(credentials(), "urn:uuid:00000000-0000-4000-8000-000000000000");
    expect(result.ok).toBe(false);
  });

  it("refuse un fichier sans jeton de renouvellement ou sans la permission du forfait", () => {
    expect(check(credentials({ refresh_token: null })).ok).toBe(false);
    expect(check(credentials({ scopes: ["openid"] })).ok).toBe(false);
  });

  it("refuse un fichier qui n'est pas un fichier d'identifiants", () => {
    expect(check("pas du JSON").ok).toBe(false);
    expect(check({ bonjour: "monde" }).ok).toBe(false);
  });

  describe("installation du fichier", () => {
    let dir: string | null = null;

    afterEach(async () => {
      if (dir !== null) {
        await rm(dir, { recursive: true, force: true });
      }
    });

    it("écrit le fichier d'identifiants validé", async () => {
      dir = await mkdtemp(path.join(tmpdir(), "mon-prof-"));
      const file = path.join(dir, "credentials.json");
      await installCredentials(credentials(), file);
      expect(JSON.parse(await readFile(file, "utf8"))).toEqual(credentials());
    });
  });
});
