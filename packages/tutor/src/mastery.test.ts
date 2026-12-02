import { describe, expect, it } from "vitest";
import {
  dueReviews,
  type MasteryAttempt,
  masteryLevel,
  masteryProgressFacts,
  ratingOf,
  renderDueReviews,
  replayMastery,
  retrievability,
  warmupFromMastery,
} from "./mastery";

/** Midi au Québec, le jour donné. */
const at = (day: string, minutes = 0) => new Date(new Date(`${day}T17:00:00Z`).getTime() + minutes * 60_000);

let next = 0;
function exercise(day: string, results: boolean[], minutes = 0): MasteryAttempt[] {
  const id = `ex-${next++}`;
  return results.map((correct, i) => ({ at: at(day, minutes + i), exerciseId: id, attemptNumber: i + 1, correct }));
}

describe("note d'une révision", () => {
  it("juste du premier coup : Good ; au deuxième : Hard ; sinon : Again", () => {
    expect(ratingOf([{ attemptNumber: 1, correct: true }])).toBe(3);
    expect(ratingOf([{ attemptNumber: 2, correct: true }, { attemptNumber: 1, correct: false }])).toBe(2);
    expect(ratingOf([{ attemptNumber: 1, correct: false }])).toBe(1);
    expect(
      ratingOf([
        { attemptNumber: 1, correct: false },
        { attemptNumber: 2, correct: false },
        { attemptNumber: 3, correct: true },
      ]),
    ).toBe(1);
  });
});

describe("rejeu FSRS", () => {
  it("rien à rejouer : aucune carte", () => {
    expect(replayMastery([])).toBeNull();
    expect(masteryLevel(null, at("2026-12-01"))).toBe("non_vue");
  });

  it("une seule révision par jour : le premier exercice de la journée compte", () => {
    const card = replayMastery([...exercise("2026-12-01", [true]), ...exercise("2026-12-01", [false, false], 5)]);
    expect(card?.reps).toBe(1);
    expect(card?.lastRating).toBe(3);
    expect(card?.attempts).toBe(3);
    expect(card?.successes).toBe(1);
    expect(card?.lastReviewDay).toBe("2026-12-01");
  });

  it("l'ordre d'enregistrement ne change rien", () => {
    const attempts = [...exercise("2026-11-20", [false, true]), ...exercise("2026-11-23", [true]), ...exercise("2026-11-30", [true])];
    const a = replayMastery(attempts);
    const b = replayMastery([...attempts].reverse());
    expect(b).toEqual(a);
  });

  it("des réussites espacées font monter la stabilité jusqu'à « maîtrisée »", () => {
    const attempts = [
      ...exercise("2026-09-08", [true]),
      ...exercise("2026-09-12", [true]),
      ...exercise("2026-09-25", [true]),
      ...exercise("2026-10-30", [true]),
    ];
    const card = replayMastery(attempts);
    expect(card).not.toBeNull();
    if (card === null) return;
    expect(card.stability).toBeGreaterThan(21);
    expect(masteryLevel(card, at("2026-10-31"))).toBe("maitrisee");
    // Longtemps après, la révision est due : « à revoir ».
    expect(masteryLevel(card, at("2027-06-01"))).toBe("a_revoir");
    expect(retrievability(card, at("2027-06-01"))).toBeLessThan(0.9);
  });

  it("une notion ratée reste en apprentissage, révision le lendemain", () => {
    const card = replayMastery(exercise("2026-12-01", [false, false, false, false]));
    expect(card?.lastRating).toBe(1);
    expect(masteryLevel(card, at("2026-12-01", 60))).toBe("apprentissage");
    expect(card !== null && card.due.getTime() <= at("2026-12-02", 60).getTime()).toBe(true);
  });
});

describe("révisions dues et réchauffement", () => {
  const offered = new Set(["ma.a", "ma.b", "ma.c"]);
  const entries = [
    { objectif: "ma.a", card: replayMastery(exercise("2026-11-20", [true])) },
    { objectif: "ma.b", card: replayMastery(exercise("2026-11-25", [false])) },
    { objectif: "ma.c", card: replayMastery(exercise("2026-11-30", [true])) },
    { objectif: "fr.hors-liste", card: replayMastery(exercise("2026-11-01", [true])) },
  ].flatMap((e) => (e.card === null ? [] : [{ objectif: e.objectif, card: e.card }]));
  const now = at("2026-12-01");

  it("seulement les objectifs offerts dont la révision est due, les plus en retard d'abord", () => {
    expect(dueReviews(entries, now, offered).map((e) => e.objectif)).toEqual(["ma.a", "ma.b"]);
  });

  it("le réchauffement prend les révisions dues déjà réussies, puis complète", () => {
    expect(warmupFromMastery(entries, now, offered, ["ma.c", "ma.a"])).toEqual(["ma.a", "ma.c"]);
  });

  it("le contexte nomme les révisions dues avec leur retard", () => {
    const due = dueReviews(entries, now, offered).map((e) => ({ ...e, titre: `Titre ${e.objectif}` }));
    const lines = renderDueReviews(due, "2026-12-01");
    expect(lines[0]).toContain("Révisions dues");
    expect(lines.join("\n")).toContain("[ma.a] Titre ma.a");
    expect(lines.join("\n")).toMatch(/révision due depuis \d+ jours?/);
    expect(renderDueReviews([], "2026-12-01")).toEqual(["- Révisions dues : aucune pour l'instant."]);
  });
});

describe("faits de progrès sur la maîtrise", () => {
  it("une notion qui monte de niveau aujourd'hui devient un fait", () => {
    const card = replayMastery([
      ...exercise("2026-11-10", [true]),
      ...exercise("2026-11-14", [true]),
      ...exercise("2026-12-01", [true]),
    ]);
    expect(card).not.toBeNull();
    if (card === null) return;
    const facts = masteryProgressFacts([{ objectif: "ma.a", card }], "2026-12-01", () => "Tables de multiplication");
    expect(facts).toHaveLength(1);
    expect(facts[0]).toContain("Tables de multiplication");
    expect(masteryProgressFacts([{ objectif: "ma.a", card }], "2026-12-02", () => "x")).toEqual([]);
  });
});
