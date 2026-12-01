import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { AGENT_NAME, API_RESOURCE, DYNAMIC_CLIENT_ID } from "./constants";
import { parseErrorBody } from "./errors";
import { buildAuthorizeUrl, createPkce, parseScopes } from "./oauth";
import { buildResponsesBody, FORBIDDEN_FIELDS, parseResponseEvent, type ResponsesRequest } from "./responses";
import { SseParser } from "@/lib/sse";

describe("PKCE", () => {
  it("le défi est le SHA-256 du vérificateur en base64url sans remplissage", () => {
    const { verifier, challenge } = createPkce();
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(challenge).toBe(createHash("sha256").update(verifier).digest("base64url"));
    expect(challenge).not.toContain("=");
  });
});

describe("buildAuthorizeUrl", () => {
  const base = {
    hostId: "urn:uuid:123e4567-e89b-42d3-a456-426614174000",
    redirectUri: "http://127.0.0.1:1455/auth/callback",
    state: "etat",
    nonce: "nonce",
    codeChallenge: "defi",
  };

  it("première inscription : client dynamique et nom de l'app", () => {
    const url = buildAuthorizeUrl({ ...base, clientId: DYNAMIC_CLIENT_ID, isNewRegistration: true });
    const q = url.searchParams;
    expect(url.origin + url.pathname).toBe("https://auth.openai.com/api/accounts/authorize");
    expect(q.get("client_id")).toBe(DYNAMIC_CLIENT_ID);
    expect(q.get("agent_name_hint")).toBe(AGENT_NAME);
    expect(q.get("ext_agent_host_id")).toBe(base.hostId);
    expect(q.get("scope")).toBe(
      "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct",
    );
    expect(q.get("resource")).toBe(API_RESOURCE);
    expect(q.get("code_challenge_method")).toBe("S256");
    expect(q.get("response_type")).toBe("code");
    expect(q.has("id_token_hint")).toBe(false);
  });

  it("reconnexion : identifiant émis, indice d'identité, sans nom de l'app", () => {
    const url = buildAuthorizeUrl({
      ...base,
      clientId: "oaiapp_abc",
      isNewRegistration: false,
      idTokenHint: "jeton",
      loginHint: "parent@example.com",
    });
    const q = url.searchParams;
    expect(q.get("client_id")).toBe("oaiapp_abc");
    expect(q.has("agent_name_hint")).toBe(false);
    expect(q.get("id_token_hint")).toBe("jeton");
    expect(q.get("login_hint")).toBe("parent@example.com");
  });
});

describe("parseScopes", () => {
  it("accepte les espaces et les +", () => {
    expect(parseScopes("openid chatgpt.tokens.use.direct+email")).toEqual([
      "chatgpt.tokens.use.direct",
      "email",
      "openid",
    ]);
    expect(parseScopes(undefined)).toEqual([]);
  });
});

describe("buildResponsesBody", () => {
  const request: ResponsesRequest = {
    model: "modele-test",
    input: [{ role: "user", content: "Bonjour" }],
    reasoning: { effort: "high" },
  };

  it("force store: false et stream: true", () => {
    const body = buildResponsesBody(request);
    expect(body.store).toBe(false);
    expect(body.stream).toBe(true);
  });

  it("refuse tout champ interdit", () => {
    for (const field of FORBIDDEN_FIELDS) {
      const bad = { ...request, [field]: 1 } as ResponsesRequest;
      expect(() => buildResponsesBody(bad)).toThrow(field);
    }
  });

  it("refuse le rôle system", () => {
    const bad = {
      ...request,
      input: [{ role: "system", content: "x" }],
    } as unknown as ResponsesRequest;
    expect(() => buildResponsesBody(bad)).toThrow("system");
  });
});

describe("parseResponseEvent", () => {
  const parse = (event: object) => [...parseResponseEvent(JSON.stringify(event))];

  it("rend un appel d'outil complet", () => {
    expect(
      parse({
        type: "response.output_item.done",
        item: { type: "function_call", id: "fc_1", call_id: "call_1", name: "noter_detour", arguments: '{"categorie":"personnel"}' },
      }),
    ).toEqual([{ type: "function_call", callId: "call_1", name: "noter_detour", arguments: '{"categorie":"personnel"}' }]);
  });

  it("rend le raisonnement chiffré sans identifiant (rien n'est stocké chez OpenAI)", () => {
    expect(
      parse({
        type: "response.output_item.done",
        item: { type: "reasoning", id: "rs_1", status: "completed", summary: [], encrypted_content: "abc" },
      }),
    ).toEqual([{ type: "reasoning", item: { type: "reasoning", summary: [], encrypted_content: "abc" } }]);
    expect(parse({ type: "response.output_item.done", item: { type: "reasoning", id: "rs_2" } })).toEqual([
      { type: "other", eventType: "response.output_item.done" },
    ]);
  });

  it("accepte les appels d'outils et le raisonnement en entrée, mais pas le rôle system", () => {
    const body = buildResponsesBody({
      model: "modele-test",
      input: [
        { role: "user", content: "Allo" },
        { type: "reasoning", encrypted_content: "abc", summary: [] },
        { type: "function_call", call_id: "c1", name: "noter_detour", arguments: "{}" },
        { type: "function_call_output", call_id: "c1", output: "{}" },
      ],
      include: ["reasoning.encrypted_content"],
    });
    expect(body.include).toEqual(["reasoning.encrypted_content"]);
  });
});

describe("SseParser", () => {
  it("assemble les messages coupés en plusieurs morceaux", () => {
    const parser = new SseParser();
    expect(parser.push('event: response.output_text.delta\ndata: {"a"')).toEqual([]);
    expect(parser.push(':1}\n\nevent: x\r\ndata: 2\r\n\r\n')).toEqual([
      { event: "response.output_text.delta", data: '{"a":1}' },
      { event: "x", data: "2" },
    ]);
  });

  it("ignore les commentaires et joint les lignes data", () => {
    const parser = new SseParser();
    expect(parser.push(": ping\n\ndata: a\ndata: b\n\n")).toEqual([{ event: null, data: "a\nb" }]);
  });

  it("rend le dernier message à la fin du flux", () => {
    const parser = new SseParser();
    parser.push("data: fin");
    expect(parser.flush()).toEqual([{ event: null, data: "fin" }]);
  });
});

describe("parseErrorBody", () => {
  it("lit les trois formes d'erreur", () => {
    expect(parseErrorBody({ error: "invalid_grant", error_description: "x" }).code).toBe(
      "invalid_grant",
    );
    expect(
      parseErrorBody({
        error: { code: "subscription_sharing_usage_limit_exceeded", message: "m" },
      }).code,
    ).toBe("subscription_sharing_usage_limit_exceeded");
    expect(parseErrorBody({ detail: "Non autorisé" })).toEqual({
      code: "unknown_error",
      message: "Non autorisé",
      param: null,
    });
  });
});
