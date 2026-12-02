import {
  type ChildPreferences,
  children,
  type ChildSex,
  type Database,
  schoolYears,
  TUTOR_CHARACTER_INFO,
  type TutorCharacter,
  type TutorAvatar,
} from "@mon-prof/db";
import { and, asc, eq, ne } from "drizzle-orm";
import type { CreateChildInput, UpdateChildInput } from "@/lib/forms/child";
import { hashSecret, verifySecret } from "../auth/secrets";

/** Ce que l'écran « Choix du profil » montre (rien de sensible). */
export interface ChildCard {
  id: string;
  firstName: string;
  tutorName: string;
  tutorAvatar: TutorAvatar;
  tutorCharacter: TutorCharacter;
  hasPin: boolean;
}

export interface ChildProfile {
  id: string;
  firstName: string;
  sex: ChildSex;
  birthDate: string;
  repeatedGrades: number[];
  adhd: boolean;
  sessionMinutes: number;
  breakEveryMinutes: number;
  /** Pauses bouge activées (réglage du parent). */
  moveBreaks: boolean;
  helps: string | null;
  discourages: string | null;
  interests: string | null;
  tutorAvatar: TutorAvatar;
  tutorCharacter: TutorCharacter;
  tutorName: string;
  hasPin: boolean;
  preferences: ChildPreferences;
  /** Année scolaire active (niveau et année civile). */
  schoolYear: { id: string; grade: number; label: string } | null;
}

export async function listChildren(db: Database): Promise<ChildCard[]> {
  const rows = await db
    .select({
      id: children.id,
      firstName: children.firstName,
      tutorName: children.tutorName,
      tutorAvatar: children.tutorAvatar,
      tutorCharacter: children.tutorCharacter,
      pinHash: children.pinHash,
    })
    .from(children)
    .orderBy(asc(children.createdAt));
  return rows.map(({ pinHash, ...card }) => ({ ...card, hasPin: pinHash !== null }));
}

export async function getChild(db: Database, id: string): Promise<ChildProfile | null> {
  const [row] = await db
    .select({ child: children, year: schoolYears })
    .from(children)
    .leftJoin(
      schoolYears,
      and(eq(schoolYears.childId, children.id), eq(schoolYears.active, true)),
    )
    .where(eq(children.id, id))
    .limit(1);
  if (row === undefined) {
    return null;
  }
  const child = row.child;
  return {
    id: child.id,
    firstName: child.firstName,
    sex: child.sex,
    birthDate: child.birthDate,
    repeatedGrades: child.repeatedGrades,
    adhd: child.adhd,
    sessionMinutes: child.sessionMinutes,
    breakEveryMinutes: child.breakEveryMinutes,
    moveBreaks: child.moveBreaks,
    helps: child.helps,
    discourages: child.discourages,
    interests: child.interests,
    tutorAvatar: child.tutorAvatar,
    tutorCharacter: child.tutorCharacter,
    tutorName: child.tutorName,
    preferences: child.preferences,
    hasPin: child.pinHash !== null,
    schoolYear: row.year === null ? null : { id: row.year.id, grade: row.year.grade, label: row.year.label },
  };
}

function profileValues(input: CreateChildInput | UpdateChildInput) {
  return {
    firstName: input.firstName,
    sex: input.sex,
    birthDate: input.birthDate,
    repeatedGrades: input.repeatedGrades,
    adhd: input.adhd,
    sessionMinutes: input.sessionMinutes,
    breakEveryMinutes: input.breakEveryMinutes,
    moveBreaks: input.moveBreaks,
    helps: input.helps,
    discourages: input.discourages,
    interests: input.interests,
    // Le prof choisi donne sa voix, ses accords et son nom.
    tutorCharacter: input.tutorCharacter,
    tutorAvatar: TUTOR_CHARACTER_INFO[input.tutorCharacter].avatar,
    tutorName: TUTOR_CHARACTER_INFO[input.tutorCharacter].name,
    preferences: {
      calmMode: input.calmMode,
      voiceSpeed: input.voiceSpeed,
      textSize: input.textSize,
      wideLetterSpacing: input.wideLetterSpacing,
    } satisfies ChildPreferences,
  };
}

/** Crée le profil et son année scolaire active. Rend l'identifiant du profil. */
export async function createChild(db: Database, input: CreateChildInput): Promise<string> {
  const pinHash = input.pin === null ? null : await hashSecret(input.pin);
  return db.transaction(async (tx) => {
    const [child] = await tx
      .insert(children)
      .values({ ...profileValues(input), pinHash })
      .returning({ id: children.id });
    await tx
      .insert(schoolYears)
      .values({ childId: child.id, grade: input.grade, label: input.schoolYear, active: true });
    return child.id;
  });
}

/**
 * Modifie le profil (changer de prof change aussi son nom). Une nouvelle année civile
 * (ex. 2027-2028) devient l'année active ; l'ancienne est gardée (une banque de mémoire par année).
 */
export async function updateChild(
  db: Database,
  id: string,
  input: UpdateChildInput,
): Promise<boolean> {
  const pinHash =
    input.pinAction === "set" && input.pin !== null ? await hashSecret(input.pin) : undefined;
  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(children)
      .set({
        ...profileValues(input),
        ...(input.pinAction === "remove" ? { pinHash: null } : {}),
        ...(pinHash !== undefined ? { pinHash } : {}),
      })
      .where(eq(children.id, id))
      .returning({ id: children.id });
    if (updated === undefined) {
      return false;
    }
    await tx
      .update(schoolYears)
      .set({ active: false })
      .where(
        and(
          eq(schoolYears.childId, id),
          eq(schoolYears.active, true),
          ne(schoolYears.label, input.schoolYear),
        ),
      );
    await tx
      .insert(schoolYears)
      .values({ childId: id, grade: input.grade, label: input.schoolYear, active: true })
      .onConflictDoUpdate({
        target: [schoolYears.childId, schoolYears.label],
        set: { grade: input.grade, active: true },
      });
    return true;
  });
}

/**
 * Supprime le profil et, en cascade, tout ce qui lui est lié dans la base : années scolaires,
 * séances et leurs événements, exercices et réponses, maîtrise, mini-examens, examens, notes
 * d'école, alertes du parent. La mémoire (Hindsight) est effacée à part (`deleteChildEverywhere`).
 */
export async function deleteChild(db: Database, id: string): Promise<boolean> {
  const deleted = await db.delete(children).where(eq(children.id, id)).returning({ id: children.id });
  return deleted.length > 0;
}

/** Vérifie le NIP d'un enfant. Sans NIP, il n'y a rien à vérifier : `true`. */
export async function verifyChildPin(db: Database, id: string, pin: string): Promise<boolean> {
  const [row] = await db
    .select({ pinHash: children.pinHash })
    .from(children)
    .where(eq(children.id, id))
    .limit(1);
  if (row === undefined) {
    return false;
  }
  return row.pinHash === null ? true : verifySecret(row.pinHash, pin);
}
