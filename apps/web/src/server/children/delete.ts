import { children, type Database, schoolYears, tutoringSessions } from "@mon-prof/db";
import { eq } from "drizzle-orm";
import type { ChildMemory } from "../memory/service";
import { deleteChild } from "./repository";

/**
 * Suppression d'un profil par le parent (2 décembre 2026) : tout ce qui touche l'enfant part,
 * sans retour possible. La mémoire (Hindsight) d'abord : si elle ne répond pas, rien n'est
 * supprimé, pour ne jamais laisser des souvenirs d'enfant sans profil. Ensuite la base, en
 * cascade. Enfin un second passage dans la mémoire, au cas où une séance s'y envoyait pendant
 * la suppression.
 */

export type DeleteChildResult =
  | { status: "supprime"; banks: number }
  | { status: "introuvable" }
  | { status: "memoire_injoignable" };

export async function deleteChildEverywhere(
  db: Database,
  childId: string,
  memory: ChildMemory | null,
): Promise<DeleteChildResult> {
  const [child] = await db.select({ id: children.id }).from(children).where(eq(children.id, childId)).limit(1);
  if (child === undefined) return { status: "introuvable" };
  const [years, sessions] = await Promise.all([
    db.select({ label: schoolYears.label }).from(schoolYears).where(eq(schoolYears.childId, childId)),
    db.select({ id: tutoringSessions.id }).from(tutoringSessions).where(eq(tutoringSessions.childId, childId)),
  ]);
  const scope = { sessionIds: sessions.map((s) => s.id), yearLabels: years.map((y) => y.label) };

  let banks = 0;
  if (memory !== null) {
    try {
      banks = await memory.forgetChild(childId, scope);
    } catch {
      return { status: "memoire_injoignable" };
    }
  }
  if (!(await deleteChild(db, childId))) return { status: "introuvable" };
  if (memory !== null) await memory.forgetChild(childId, scope).catch(() => undefined);
  return { status: "supprime", banks };
}
