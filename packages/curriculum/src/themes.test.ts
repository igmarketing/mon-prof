import { describe, expect, it } from "vitest";
import { loadCurriculum, matchesPrefix, objectivesForGrade, THEMES, themeIdsOf, themesForCatalog } from "./index";

const curriculum = loadCurriculum();
const everyId = curriculum.files.flatMap((f) =>
  f.kind === "francais" || f.kind === "mathematique" ? f.data.elements.map((e) => e.id) : [],
);

describe("thèmes de l'année", () => {
  it("ont des identifiants uniques et des libellés courts", () => {
    expect(new Set(THEMES.map((t) => t.id)).size).toBe(THEMES.length);
    for (const t of THEMES) {
      expect(t.libelle.length).toBeLessThanOrEqual(32);
      expect(t.id).not.toMatch(/^(fr|ma)\./);
    }
  });

  it("renvoient chacun à des éléments réels du programme (aucun préfixe orphelin)", () => {
    for (const t of THEMES) {
      for (const p of t.prefixes) {
        expect(everyId.some((id) => matchesPrefix(id, p)), `${t.id} : ${p}`).toBe(true);
      }
    }
  });

  it("sont tous offerts en 3e et en 4e année, avec des objectifs de la bonne matière", () => {
    for (const grade of ["3e", "4e"] as const) {
      const themes = themesForCatalog(objectivesForGrade(curriculum, grade));
      expect(themes.map((t) => t.id).sort()).toEqual(THEMES.map((t) => t.id).sort());
      for (const t of themes) {
        expect(t.objectifs.length).toBeGreaterThan(0);
        expect(t.objectifs.every((o) => o.matiere === t.matiere)).toBe(true);
      }
    }
  });

  it("respectent les frontières de segment et retrouvent le thème d'un objectif", () => {
    expect(matchesPrefix("ma.arithmetique.sens-et-ecriture-des-nombres.B.3", "ma.arithmetique.sens-et-ecriture-des-nombres.B")).toBe(true);
    expect(matchesPrefix("ma.x.B3", "ma.x.B")).toBe(false);
    expect(themeIdsOf("ma.arithmetique.sens-et-ecriture-des-nombres.B.3")).toEqual(["fractions"]);
    expect(themeIdsOf("fr.grammaire-phrase.conjugaison.4.1")).toEqual(["conjugaison"]);
  });
});
