import { beforeEach, describe, expect, it, vi } from "vitest";
import { issueSpeechToken, resetSpeechTokenCache } from "./azure-token";

const config = { key: "cle-de-test", region: "canadacentral" };

function fakeFetch(token = "jeton-de-test") {
  return vi.fn<typeof fetch>(async () => new Response(token, { status: 200 }));
}

describe("issueSpeechToken", () => {
  beforeEach(() => resetSpeechTokenCache());

  it("demande un jeton à la région Azure avec la clé, côté serveur", async () => {
    const fetchImpl = fakeFetch();
    const token = await issueSpeechToken(config, 0, fetchImpl);
    expect(token).toEqual({ token: "jeton-de-test", region: "canadacentral", expiresInMs: 600_000 });
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe("https://canadacentral.api.cognitive.microsoft.com/sts/v1.0/issueToken");
    expect(init?.method).toBe("POST");
    expect(init?.headers).toEqual({ "Ocp-Apim-Subscription-Key": "cle-de-test" });
  });

  it("réutilise le jeton pendant 8 minutes, puis en demande un neuf", async () => {
    const fetchImpl = fakeFetch();
    await issueSpeechToken(config, 0, fetchImpl);
    const reused = await issueSpeechToken(config, 5 * 60_000, fetchImpl);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(reused.expiresInMs).toBe(5 * 60_000);
    await issueSpeechToken(config, 8 * 60_000, fetchImpl);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("signale un refus d'Azure sans garder de jeton", async () => {
    const refused = vi.fn<typeof fetch>(async () => new Response("", { status: 401 }));
    await expect(issueSpeechToken(config, 0, refused)).rejects.toThrow("401");
    const fetchImpl = fakeFetch();
    await issueSpeechToken(config, 1, fetchImpl);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("refuse une région qui pourrait détourner l'adresse", async () => {
    const fetchImpl = fakeFetch();
    await expect(
      issueSpeechToken({ key: "x", region: "evil.example.com/" }, 0, fetchImpl),
    ).rejects.toThrow("Région");
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
