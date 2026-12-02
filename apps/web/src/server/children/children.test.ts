import { children, type DatabaseHandle, schoolYears } from "@mon-prof/db";
import { createTestDatabase } from "@mon-prof/db/testing";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  type CreateChildInput,
  createChildSchema,
  type UpdateChildInput,
  updateChildSchema,
} from "@/lib/forms/child";
import { createChild, getChild, listChildren, updateChild, verifyChildPin } from "./repository";

let handle: DatabaseHandle;

beforeEach(async () => {
  handle = await createTestDatabase();
});

afterEach(async () => {
  await handle.close();
});

const form = {
  firstName: "Léa",
  sex: "female",
  birthDate: "2017-03-14",
  grade: "4",
  schoolYear: "2026-2027",
  repeatedGrades: [],
  adhd: "on",
  sessionMinutes: "20",
  breakEveryMinutes: "8",
  moveBreaks: "on",
  tutorCharacter: "femme-tresse",
  voiceSpeed: "normal",
  textSize: "normal",
};

function createInput(extra: Record<string, unknown> = {}): CreateChildInput {
  return createChildSchema.parse({ ...form, ...extra });
}

function updateInput(extra: Record<string, unknown> = {}): UpdateChildInput {
  return updateChildSchema.parse({ ...form, ...extra });
}

describe("NIP de l'enfant", () => {
  it("est haché avec Argon2id, jamais stocké en clair", async () => {
    const id = await createChild(handle.db, createInput({ pin: "4821" }));
    const [row] = await handle.db.select().from(children).where(eq(children.id, id));
    expect(row.pinHash).toMatch(/^\$argon2id\$/);
    expect(row.pinHash).not.toContain("4821");
  });

  it("ouvre le profil avec le bon NIP seulement", async () => {
    const id = await createChild(handle.db, createInput({ pin: "4821" }));
    expect(await verifyChildPin(handle.db, id, "4821")).toBe(true);
    expect(await verifyChildPin(handle.db, id, "1234")).toBe(false);
    expect(await verifyChildPin(handle.db, id, "")).toBe(false);
  });

  it("n'est pas demandé quand le parent n'en a pas mis", async () => {
    const id = await createChild(handle.db, createInput({ pin: "" }));
    expect((await getChild(handle.db, id))?.hasPin).toBe(false);
    expect(await verifyChildPin(handle.db, id, "0000")).toBe(true);
  });

  it("ne vaut que pour son propre profil", async () => {
    const lea = await createChild(handle.db, createInput({ pin: "4821" }));
    const max = await createChild(handle.db, createInput({ firstName: "Max", pin: "1111" }));
    expect(await verifyChildPin(handle.db, max, "4821")).toBe(false);
    expect(await verifyChildPin(handle.db, lea, "1111")).toBe(false);
  });

  it("refuse un profil inexistant", async () => {
    expect(await verifyChildPin(handle.db, "00000000-0000-4000-8000-000000000000", "1234")).toBe(false);
  });

  it("se garde, se change ou se retire à la modification", async () => {
    const id = await createChild(handle.db, createInput({ pin: "4821" }));
    await updateChild(handle.db, id, updateInput({ pinAction: "keep" }));
    expect(await verifyChildPin(handle.db, id, "4821")).toBe(true);
    await updateChild(handle.db, id, updateInput({ pinAction: "set", pin: "9090" }));
    expect(await verifyChildPin(handle.db, id, "9090")).toBe(true);
    expect(await verifyChildPin(handle.db, id, "4821")).toBe(false);
    await updateChild(handle.db, id, updateInput({ pinAction: "remove" }));
    expect((await getChild(handle.db, id))?.hasPin).toBe(false);
  });
});

describe("profils enfants", () => {
  it("garde tous les champs du profil", async () => {
    const id = await createChild(
      handle.db,
      createInput({
        repeatedGrades: ["2"],
        helps: "Des exemples avec le hockey",
        interests: "hockey, dinosaures",
        calmMode: "on",
        textSize: "large",
      }),
    );
    expect(await getChild(handle.db, id)).toMatchObject({
      firstName: "Léa",
      sex: "female",
      birthDate: "2017-03-14",
      repeatedGrades: [2],
      adhd: true,
      sessionMinutes: 20,
      breakEveryMinutes: 8,
      moveBreaks: true,
      helps: "Des exemples avec le hockey",
      discourages: null,
      interests: "hockey, dinosaures",
      tutorAvatar: "femme",
      tutorCharacter: "femme-tresse",
      tutorName: "Camille",
      preferences: { calmMode: true, voiceSpeed: "normal", textSize: "large", wideLetterSpacing: false },
      schoolYear: { grade: 4, label: "2026-2027" },
    });
  });

  it("ne montre au choix du profil que le prénom, le prof et la présence d'un NIP", async () => {
    await createChild(handle.db, createInput({ pin: "4821" }));
    const [card] = await listChildren(handle.db);
    expect(Object.keys(card).sort()).toEqual(["firstName", "hasPin", "id", "tutorAvatar", "tutorCharacter", "tutorName"]);
    expect(card.hasPin).toBe(true);
  });

  it("donne au prof la voix et le nom du personnage choisi", async () => {
    const id = await createChild(handle.db, createInput());
    await updateChild(handle.db, id, updateInput({ tutorCharacter: "homme-barbe", firstName: "Léa-Rose" }));
    expect(await getChild(handle.db, id)).toMatchObject({
      firstName: "Léa-Rose",
      tutorCharacter: "homme-barbe",
      tutorAvatar: "homme",
      tutorName: "Mathieu",
    });
  });

  it("garde les années scolaires passées et n'en active qu'une", async () => {
    const id = await createChild(handle.db, createInput());
    await updateChild(handle.db, id, updateInput({ schoolYear: "2027-2028", grade: "4" }));
    const years = await handle.db
      .select({ label: schoolYears.label, active: schoolYears.active })
      .from(schoolYears)
      .where(eq(schoolYears.childId, id))
      .orderBy(schoolYears.label);
    expect(years).toEqual([
      { label: "2026-2027", active: false },
      { label: "2027-2028", active: true },
    ]);
    expect((await getChild(handle.db, id))?.schoolYear).toMatchObject({ grade: 4, label: "2027-2028" });
  });

  it("signale un profil disparu", async () => {
    expect(await updateChild(handle.db, "00000000-0000-4000-8000-000000000000", updateInput())).toBe(false);
  });
});
