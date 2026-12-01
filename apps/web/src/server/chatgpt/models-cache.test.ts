import { describe, expect, it } from "vitest";
import { fastTierOf, reasoningLevelsOf } from "./models-cache";
import type { ModelInfo } from "./models";

function model(raw: Record<string, unknown>): ModelInfo {
  return { slug: "modele-test", displayName: "Modèle test", raw };
}

describe("fastTierOf", () => {
  it("trouve le niveau « Fast » dans la liste des niveaux de service", () => {
    expect(
      fastTierOf(
        model({ service_tiers: [{ id: "priority", name: "Fast", description: "1.5x speed" }] }),
      ),
    ).toEqual({ id: "priority", description: "1.5x speed" });
  });

  it("rend null si le modèle n'offre pas de mode rapide", () => {
    expect(fastTierOf(model({}))).toBeNull();
    expect(fastTierOf(model({ service_tiers: [{ id: "flex", name: "Flex" }] }))).toBeNull();
    expect(fastTierOf(undefined)).toBeNull();
  });
});

describe("reasoningLevelsOf", () => {
  it("accepte les chaînes et les objets { effort }", () => {
    expect(
      reasoningLevelsOf(model({ supported_reasoning_levels: ["low", { effort: "high" }, 3] })),
    ).toEqual(["low", "high"]);
  });
});
