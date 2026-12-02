import { describe, expect, it } from "vitest";
import {
  changePasswordSchema,
  installSchema,
  loginSchema,
  safeReturnPath,
  usernameSchema,
} from "./auth";
import {
  ageOn,
  createChildSchema,
  currentSchoolYear,
  pinEntrySchema,
  updateChildSchema,
} from "./child";
import { fieldErrorsOf, formDataToObject } from "./form-data";
import { aiSettingsFormSchema, checkAgainstModels, type ModelChoice } from "./settings";

const PASSWORD = "une phrase de passe assez longue";

function errorsOf(result: { success: boolean; error?: Parameters<typeof fieldErrorsOf>[0] }) {
  return result.success || result.error === undefined ? {} : fieldErrorsOf(result.error);
}

describe("formulaire d'installation", () => {
  const valid = { token: " jeton ", username: " Parent ", password: PASSWORD, confirmation: PASSWORD };

  it("accepte un formulaire complet et met le nom en minuscules", () => {
    expect(installSchema.parse(valid)).toMatchObject({ token: "jeton", username: "parent" });
  });

  it("exige un mot de passe de 12 caractères", () => {
    const result = installSchema.safeParse({ ...valid, password: "court", confirmation: "court" });
    expect(errorsOf(result).password?.[0]).toContain("12 caractères");
  });

  it("exige une confirmation identique", () => {
    const result = installSchema.safeParse({ ...valid, confirmation: `${PASSWORD}!` });
    expect(errorsOf(result).confirmation).toEqual(["Les deux mots de passe ne sont pas pareils."]);
  });

  it("exige le jeton", () => {
    expect(errorsOf(installSchema.safeParse({ ...valid, token: "  " })).token).toBeDefined();
  });

  it("refuse un texte de mot de passe énorme (protection du hachage)", () => {
    const huge = "x".repeat(201);
    expect(installSchema.safeParse({ ...valid, password: huge, confirmation: huge }).success).toBe(false);
  });
});

describe("nom d'utilisateur", () => {
  it.each(["parent", "papa.2", "mon_compte", "a-b-c"])("accepte « %s »", (name) => {
    expect(usernameSchema.safeParse(name).success).toBe(true);
  });

  it.each(["ab", "élodie", "deux mots", "-tiret", "x".repeat(33)])("refuse « %s »", (name) => {
    expect(usernameSchema.safeParse(name).success).toBe(false);
  });
});

describe("connexion et mot de passe", () => {
  it("exige un nom et un mot de passe", () => {
    const errors = errorsOf(loginSchema.safeParse({ username: " ", password: "" }));
    expect(errors.username).toBeDefined();
    expect(errors.password).toBeDefined();
  });

  it("refuse un nouveau mot de passe identique à l'actuel", () => {
    const result = changePasswordSchema.safeParse({
      currentPassword: PASSWORD,
      newPassword: PASSWORD,
      confirmation: PASSWORD,
    });
    expect(errorsOf(result).newPassword?.[0]).toContain("différent");
  });

  it("accepte un changement valide", () => {
    expect(
      changePasswordSchema.safeParse({
        currentPassword: "k7mx-2qhd-v9tr-c4np",
        newPassword: PASSWORD,
        confirmation: PASSWORD,
      }).success,
    ).toBe(true);
  });
});

describe("adresse de retour", () => {
  it("garde un chemin de l'app", () => {
    expect(safeReturnPath("/parent/reglages", "/")).toBe("/parent/reglages");
  });

  it.each(["//exemple.com", "https://exemple.com", "parent", "/\\exemple.com", undefined, 42])(
    "refuse %s",
    (value) => {
      expect(safeReturnPath(value, "/")).toBe("/");
    },
  );
});

const child = {
  firstName: "Léa",
  sex: "female",
  birthDate: "2017-03-14",
  grade: "4",
  schoolYear: "2026-2027",
  repeatedGrades: ["2", "2"],
  adhd: "on",
  sessionMinutes: "20",
  breakEveryMinutes: "8",
  moveBreaks: "on",
  helps: "  ",
  tutorCharacter: "femme-tresse",
  voiceSpeed: "normal",
  textSize: "normal",
  pin: "",
};

describe("profil enfant", () => {
  it("convertit le formulaire en valeurs typées", () => {
    expect(createChildSchema.parse(child)).toMatchObject({
      grade: 4,
      sessionMinutes: 20,
      repeatedGrades: [2],
      adhd: true,
      calmMode: false,
      helps: null,
      pin: null,
    });
  });

  it("accepte les prénoms composés et accentués", () => {
    for (const firstName of ["Jean-Éloi", "Anne Marie", "Zoë", "D'Arcy"]) {
      expect(createChildSchema.safeParse({ ...child, firstName }).success).toBe(true);
    }
  });

  it.each([
    ["firstName", ""],
    ["firstName", "L3a"],
    ["sex", "autre"],
    ["birthDate", "2017-02-30"],
    ["birthDate", "2999-01-01"],
    ["grade", "5"],
    ["schoolYear", "2026-2028"],
    ["sessionMinutes", "120"],
    ["tutorCharacter", "robot"],
    ["tutorCharacter", "femme"],
    ["pin", "123"],
    ["pin", "12a4"],
    ["voiceSpeed", "turbo"],
  ])("refuse %s = « %s »", (field, value) => {
    const errors = errorsOf(createChildSchema.safeParse({ ...child, [field]: value }));
    expect(errors[field]).toHaveLength(1);
  });

  it("exige que la pause bouge revienne avant la fin de la séance", () => {
    const errors = errorsOf(
      createChildSchema.safeParse({ ...child, sessionMinutes: "15", breakEveryMinutes: "15" }),
    );
    expect(errors.breakEveryMinutes).toBeDefined();
  });

  it("pauses bouge : cochées par le formulaire, désactivables ; sans pause, la fréquence ne bloque pas", () => {
    expect(createChildSchema.parse(child).moveBreaks).toBe(true);
    // Case décochée : le navigateur n'envoie pas le champ.
    const off = createChildSchema.safeParse({ ...child, moveBreaks: undefined, sessionMinutes: "15", breakEveryMinutes: "15" });
    expect(off.success && off.data.moveBreaks).toBe(false);
  });

  it("refuse une année reprise inconnue", () => {
    expect(createChildSchema.safeParse({ ...child, repeatedGrades: ["7"] }).success).toBe(false);
  });

  it("à la modification, demande le nouveau NIP si on veut le changer", () => {
    const update = { ...child };
    expect(errorsOf(updateChildSchema.safeParse({ ...update, pinAction: "set" })).pin).toBeDefined();
    expect(updateChildSchema.safeParse({ ...update, pinAction: "set", pin: "4821" }).success).toBe(true);
    expect(updateChildSchema.parse({ ...update }).pinAction).toBe("keep");
  });

  it("valide le NIP saisi par l'enfant", () => {
    expect(pinEntrySchema.safeParse({ pin: "0042" }).success).toBe(true);
    expect(pinEntrySchema.safeParse({ pin: "42" }).success).toBe(false);
    expect(pinEntrySchema.safeParse({ pin: "abcd" }).success).toBe(false);
  });
});

describe("âge et année scolaire", () => {
  it("calcule l'âge en années révolues", () => {
    expect(ageOn("2016-12-02", new Date(2026, 11, 1))).toBe(9);
    expect(ageOn("2016-12-01", new Date(2026, 11, 1))).toBe(10);
  });

  it("change d'année scolaire l'été", () => {
    expect(currentSchoolYear(new Date(2026, 11, 1))).toBe("2026-2027");
    expect(currentSchoolYear(new Date(2027, 4, 15))).toBe("2026-2027");
    expect(currentSchoolYear(new Date(2027, 7, 20))).toBe("2027-2028");
  });
});

const MODELS: ModelChoice[] = [
  { slug: "gpt-6.1-terra", displayName: "GPT-6.1 Terra", reasoningLevels: ["low", "high", "ultra"], fastTier: null },
  { slug: "gpt-6.2-sol", displayName: "GPT-6.2-Sol", reasoningLevels: ["low", "medium"], fastTier: null },
];

function aiForm(overrides: Record<string, Record<string, string>> = {}) {
  const base = { model: "", effort: "high" };
  return {
    conversation: { ...base, fast: "on", ...overrides.conversation },
    generation: { ...base, ...overrides.generation },
    correction: { ...base, ...overrides.correction },
    bilan: { ...base, ...overrides.bilan },
  };
}

describe("réglages IA", () => {
  it("convertit le formulaire (vide = modèle par défaut)", () => {
    const parsed = aiSettingsFormSchema.parse(aiForm({ bilan: { model: "gpt-6.2-sol", effort: "low" } }));
    expect(parsed.conversation).toEqual({ model: null, effort: "high", fast: true });
    expect(parsed.bilan).toEqual({ model: "gpt-6.2-sol", effort: "low", fast: false });
  });

  it("refuse un effort mal formé", () => {
    expect(aiSettingsFormSchema.safeParse(aiForm({ bilan: { effort: "HIGH!" } })).success).toBe(false);
  });

  it("vérifie le modèle et l'effort contre la liste du compte", () => {
    const ok = aiSettingsFormSchema.parse(aiForm({ generation: { model: "gpt-6.2-sol", effort: "medium" } }));
    expect(checkAgainstModels(ok, MODELS, "gpt-6.1-terra")).toEqual({});

    const bad = aiSettingsFormSchema.parse(
      aiForm({ generation: { model: "gpt-6.2-sol", effort: "high" }, bilan: { model: "disparu" } }),
    );
    expect(checkAgainstModels(bad, MODELS, "gpt-6.1-terra")).toEqual({
      "generation.effort": ["Effort non accepté par GPT-6.2-Sol."],
      "bilan.model": ["Ce modèle n'est plus offert par le compte ChatGPT."],
    });
  });

  it("vérifie l'effort du modèle par défaut quand aucun modèle n'est choisi", () => {
    const form = aiSettingsFormSchema.parse(aiForm({ correction: { effort: "medium" } }));
    expect(checkAgainstModels(form, MODELS, "gpt-6.1-terra")).toHaveProperty("correction.effort");
  });
});

describe("conversion d'un FormData", () => {
  it("gère les champs imbriqués, les cases à cocher multiples et ignore les champs internes", () => {
    const data = new FormData();
    data.append("conversation.model", "gpt-6.1-terra");
    data.append("repeatedGrades", "1");
    data.append("repeatedGrades", "3");
    data.append("$ACTION_ID_abc", "");
    data.append("photo", new Blob(["x"]));
    expect(formDataToObject(data, { arrays: ["repeatedGrades", "vide"] })).toEqual({
      conversation: { model: "gpt-6.1-terra" },
      repeatedGrades: ["1", "3"],
      vide: [],
    });
  });
});
