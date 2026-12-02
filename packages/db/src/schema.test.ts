import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DatabaseHandle } from "./client";
import { children, schoolYears, users } from "./schema";
import { createTestDatabase } from "./testing";

let handle: DatabaseHandle;

beforeAll(async () => {
  handle = await createTestDatabase();
});

afterAll(async () => {
  await handle.close();
});

const child = {
  firstName: "Léa",
  sex: "female" as const,
  birthDate: "2017-03-14",
  tutorAvatar: "femme" as const,
  tutorCharacter: "femme-tresse" as const,
  tutorName: "Mélodie",
};

describe("migrations", () => {
  it("refusent un nom d'utilisateur en majuscules", async () => {
    await expect(
      handle.db.insert(users).values({ username: "Parent", passwordHash: "x" }),
    ).rejects.toThrow();
  });

  it("donnent des valeurs par défaut TDAH au profil enfant", async () => {
    const [row] = await handle.db.insert(children).values(child).returning();
    expect(row.adhd).toBe(true);
    expect(row.sessionMinutes).toBe(20);
    expect(row.breakEveryMinutes).toBe(8);
    expect(row.repeatedGrades).toEqual([]);
    expect(row.preferences.calmMode).toBe(false);
    expect(row.pinHash).toBeNull();
  });

  it("n'acceptent qu'une année scolaire active par enfant", async () => {
    const [row] = await handle.db.insert(children).values(child).returning();
    await handle.db.insert(schoolYears).values({ childId: row.id, grade: 4, label: "2026-2027" });
    await expect(
      handle.db.insert(schoolYears).values({ childId: row.id, grade: 5, label: "2027-2028" }),
    ).rejects.toThrow();
    await handle.db
      .insert(schoolYears)
      .values({ childId: row.id, grade: 5, label: "2027-2028", active: false });
  });

  it("refusent une durée de séance hors limites", async () => {
    await expect(
      handle.db.insert(children).values({ ...child, sessionMinutes: 120 }),
    ).rejects.toThrow();
  });
});
