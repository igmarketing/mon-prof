import { frenchDataForGrade, loadCurriculum } from "@mon-prof/curriculum";
import { describe, expect, it } from "vitest";
import { FAMILIES, generateExercise, type Level } from "./index";

const french = frenchDataForGrade(loadCurriculum(), "4e");
const LEVELS: Level[] = [1, 2, 3];
const tokens = (text: string) => text.toLocaleLowerCase("fr-CA").replace(/[\u202f\u00a0]/g, " ").split(/[^\p{L}\d,]+/u);

describe("indice 3 : la première étape, préparée par le code", () => {
  it("existe pour chaque exercice et ne donne jamais la réponse finale", () => {
    for (const family of FAMILIES) {
      for (const objectif of family.objectifs) {
        for (const niveau of LEVELS) {
          for (let graine = 1; graine <= 40; graine++) {
            const ex = generateExercise({ objectif, niveau, graine, francais: french });
            const label = `${family.id} ${objectif} ${niveau} ${graine}`;
            if (ex === null) throw new Error(label);
            expect(ex.premiereEtape, label).not.toBeNull();
            const hint = ex.premiereEtape ?? "";
            const words = (s: string) => s.split(/\s+/).filter((w) => /[\p{L}\d]/u.test(w)).length;
            expect(hint.split(/(?<=[.?!])\s+/).every((s) => words(s) <= 18), `${label} : ${hint}`).toBe(true);
            const answer = ex.reponseTexte.toLocaleLowerCase("fr-CA").replace(/[\u202f\u00a0]/g, " ");
            if (answer.replace(/\s/g, "").length >= 3) {
              // Mot ou nombre de la réponse : jamais dans l'indice (une sélection de mots se vérifie mot à mot).
              const words = ex.reponse.kind === "ensemble" ? [] : [answer.replace(/\s/g, "")];
              for (const w of words) expect(tokens(hint.replace(/(\d) (?=\d{3}\b)/g, "$1")), `${label} : ${hint} / ${answer}`).not.toContain(w);
            }
          }
        }
      }
    }
  });

  it("fait la colonne des unités d'une addition posée, avec la retenue", () => {
    for (let graine = 1; graine <= 50; graine++) {
      const ex = generateExercise({ objectif: "ma.arithmetique.operations-sur-des-nombres.A.4.b", niveau: 2, graine });
      if (ex?.visuel?.type !== "operation_posee") throw new Error("addition absente");
      const [a, b] = ex.visuel.termes;
      const s = (a % 10) + (b % 10);
      expect(ex.premiereEtape).toBe(
        s >= 10
          ? `Les unités d'abord : ${a % 10} + ${b % 10} = ${s}. On écrit ${s - 10} et on retient 1 dizaine.`
          : `Les unités d'abord : ${a % 10} + ${b % 10} = ${s}. On écrit ${s}.`,
      );
    }
  });
});
