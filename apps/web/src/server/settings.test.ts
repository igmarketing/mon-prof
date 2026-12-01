import { appSettings, type DatabaseHandle } from "@mon-prof/db";
import { createTestDatabase } from "@mon-prof/db/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ModelInfo } from "./chatgpt/models";
import {
  DEFAULT_SETTINGS,
  invalidateSettingsCache,
  loadSettings,
  resolveTaskModel,
  saveSettings,
} from "./settings";

let handle: DatabaseHandle;

beforeEach(async () => {
  invalidateSettingsCache();
  handle = await createTestDatabase();
});

afterEach(async () => {
  await handle.close();
});

const model = (slug: string, displayName: string): ModelInfo => ({ slug, displayName, raw: {} });
const MODELS = [model("gpt-6.2-sol", "GPT-6.2-Sol"), model("gpt-6.1-terra", "GPT-6.1 Terra")];

describe("réglages en base", () => {
  it("donne les valeurs par défaut (effort high, Fast en conversation) quand rien n'est choisi", async () => {
    const settings = await loadSettings(handle.db);
    expect(settings).toEqual(DEFAULT_SETTINGS);
    expect(settings.tasks.conversation).toEqual({ model: null, effort: "high", fast: true });
    expect(settings.tasks.bilan).toEqual({ model: null, effort: "high", fast: false });
  });

  it("enregistre le modèle et l'effort d'une tâche sans toucher aux autres", async () => {
    await saveSettings(handle.db, {
      tasks: { generation: { model: "gpt-6.2-sol", effort: "medium", fast: false } },
    });
    const settings = await loadSettings(handle.db);
    expect(settings.tasks.generation).toEqual({ model: "gpt-6.2-sol", effort: "medium", fast: false });
    expect(settings.tasks.conversation).toEqual(DEFAULT_SETTINGS.tasks.conversation);
  });

  it("enregistre la voix et la reconnaissance vocale", async () => {
    const voice = { femme: "fr-CA-Sylvie:DragonHDLatestNeural", homme: "fr-CA-JeanNeural", ratePercent: -10 };
    await saveSettings(handle.db, { voice });
    expect((await loadSettings(handle.db)).voice).toEqual(voice);
  });

  it("refuse une valeur invalide à l'enregistrement", async () => {
    await expect(
      saveSettings(handle.db, { tasks: { bilan: { model: "x y", effort: "HIGH", fast: false } } }),
    ).rejects.toThrow();
  });

  it("revient aux valeurs par défaut si une valeur en base est illisible", async () => {
    await handle.db.insert(appSettings).values({ key: "voice", value: { femme: 42 } });
    expect((await loadSettings(handle.db)).voice).toEqual(DEFAULT_SETTINGS.voice);
  });
});

describe("modèle d'une tâche", () => {
  it("prend le modèle par défaut par son nom affiché, jamais par un identifiant codé en dur", () => {
    expect(resolveTaskModel(DEFAULT_SETTINGS, "conversation", MODELS)).toEqual({
      slug: "gpt-6.1-terra",
      source: "default",
    });
  });

  it("prend le choix du parent quand il est offert", () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      tasks: { ...DEFAULT_SETTINGS.tasks, bilan: { model: "gpt-6.2-sol", effort: "high", fast: false } },
    };
    expect(resolveTaskModel(settings, "bilan", MODELS)).toEqual({ slug: "gpt-6.2-sol", source: "chosen" });
  });

  it("ne bloque pas l'enfant si le modèle choisi a disparu", () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      tasks: { ...DEFAULT_SETTINGS.tasks, conversation: { model: "disparu", effort: "high", fast: true } },
    };
    expect(resolveTaskModel(settings, "conversation", MODELS)).toEqual({
      slug: "gpt-6.1-terra",
      source: "fallback",
    });
    expect(resolveTaskModel(settings, "conversation", [model("gpt-6.2-sol", "GPT-6.2-Sol")])).toEqual({
      slug: "gpt-6.2-sol",
      source: "fallback",
    });
    expect(resolveTaskModel(settings, "conversation", [])).toBeNull();
  });
});
