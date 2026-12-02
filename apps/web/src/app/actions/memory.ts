"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { childIdSchema } from "@/lib/forms/child";
import type { FormState } from "@/lib/forms/form-data";
import { requireParent } from "@/server/auth/current";
import { getChild } from "@/server/children/repository";
import { getDb } from "@/server/db";
import { childMemoryFor } from "@/server/memory/connect";
import { HindsightError } from "@/server/memory/hindsight";
import { banksOf } from "@/server/memory/service";

/**
 * Contrôle de la mémoire du prof par le parent (phase 5 ; docs/memoire.md) : ajouter une note,
 * retirer un souvenir erroné, mettre à jour les modèles mentaux.
 */

const noteSchema = z
  .string()
  .trim()
  .min(5, "Écris au moins quelques mots.")
  .max(600, "600 caractères au plus : une note courte se retient mieux.");

const bankKindSchema = z.enum(["profil", "annee"]);
const memoryIdSchema = z.string().regex(/^[A-Za-z0-9-]{1,80}$/);

function pathOf(childId: string): string {
  return `/parent/enfants/${childId}/memoire`;
}

function failure(error: unknown): string {
  if (error instanceof HindsightError) {
    return error.status === 500
      ? "Hindsight n'a pas pu traiter la note : sa connexion ChatGPT est-elle faite (pnpm memory:login) ?"
      : error.message;
  }
  return "La mémoire n'a pas répondu. Réessaie dans un moment.";
}

async function context(childId: string) {
  const id = childIdSchema.parse(childId);
  await requireParent(pathOf(id));
  const db = getDb();
  const child = await getChild(db, id);
  const memory = childMemoryFor(db);
  return { id, child, memory };
}

/** Note du parent, envoyée à la banque profil (« Il a eu une journée difficile »). */
export async function addMemoryNoteAction(childId: string, _previous: FormState, formData: FormData): Promise<FormState> {
  const { id, child, memory } = await context(childId);
  if (child === null) return { status: "error", message: "Profil introuvable." };
  if (memory === null) return { status: "error", message: "La mémoire n'est pas connectée (HINDSIGHT_URL)." };
  const parsed = noteSchema.safeParse(formData.get("note"));
  if (!parsed.success) {
    return { status: "error", message: parsed.error.issues[0]?.message ?? "Note invalide.", values: { note: String(formData.get("note") ?? "") } };
  }
  try {
    await memory.addParentNote(child, parsed.data);
  } catch (error) {
    return { status: "error", message: failure(error), values: { note: parsed.data } };
  }
  revalidatePath(pathOf(id));
  return { status: "success", message: "Note gardée. Le prof s'en servira dès la prochaine séance." };
}

/** Retire un souvenir erroné (archivé par Hindsight, donc récupérable par l'administrateur). */
export async function invalidateMemoryAction(childId: string, bankKind: string, memoryId: string): Promise<void> {
  const { id, child, memory } = await context(childId);
  if (child === null || memory === null) return;
  const bank = banksOf(child).find((b) => b.kind === bankKindSchema.parse(bankKind));
  if (bank === undefined) return;
  await memory.invalidate(bank, memoryIdSchema.parse(memoryId)).catch(() => undefined);
  revalidatePath(pathOf(id));
}

/** Demande à Hindsight de refaire les modèles mentaux (en arrière-plan chez lui). */
export async function refreshMentalModelsAction(childId: string): Promise<void> {
  const { id, child, memory } = await context(childId);
  if (child === null || memory === null) return;
  await memory.refreshMentalModels(child).catch(() => undefined);
  revalidatePath(pathOf(id));
}
