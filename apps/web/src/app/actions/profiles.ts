"use server";

import { redirect } from "next/navigation";
import { childIdSchema, pinEntrySchema } from "@/lib/forms/child";
import { fieldErrorsOf, type FormState, formDataToObject } from "@/lib/forms/form-data";
import { requireSession } from "@/server/auth/current";
import { formatRetryDelay, limiters } from "@/server/auth/rate-limit";
import { setActiveChild } from "@/server/auth/sessions";
import { getChild, verifyChildPin } from "@/server/children/repository";
import { getDb } from "@/server/db";
import { childMemoryFor } from "@/server/memory/connect";
import { closeOpenSessions } from "@/server/tutor/repository";

/**
 * Choix du profil (mode enfant). Les textes de ces actions sont lus par l'enfant :
 * phrases courtes, jamais punitives (docs/tdah-pedagogie.md).
 */

/** Ouvre un profil sans NIP, ou envoie vers le pavé du NIP. */
export async function openProfileAction(childId: string): Promise<void> {
  const { session } = await requireSession("/");
  const id = childIdSchema.safeParse(childId);
  if (!id.success) {
    redirect("/");
  }
  const db = getDb();
  const child = await getChild(db, id.data);
  if (child === null) {
    redirect("/");
  }
  if (child.hasPin) {
    redirect(`/profil/${child.id}`);
  }
  await setActiveChild(db, session.id, child.id);
  redirect("/enfant");
}

export async function enterPinAction(
  childId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const { session } = await requireSession(`/profil/${childId}`);
  const id = childIdSchema.safeParse(childId);
  if (!id.success) {
    redirect("/");
  }
  const key = `pin:${id.data}`;
  const limit = limiters().pin.check(key);
  if (!limit.allowed) {
    return {
      status: "error",
      message: `On fait une pause. Réessaie dans ${formatRetryDelay(limit.retryAfterMs)}.`,
    };
  }
  const parsed = pinEntrySchema.safeParse(formDataToObject(formData));
  if (!parsed.success) {
    return { status: "error", fieldErrors: fieldErrorsOf(parsed.error) };
  }
  const db = getDb();
  if (!(await verifyChildPin(db, id.data, parsed.data.pin))) {
    limiters().pin.fail(key);
    return { status: "error", message: "Ce n'est pas le bon NIP. Essaie encore !" };
  }
  limiters().pin.reset(key);
  await setActiveChild(db, session.id, id.data);
  redirect("/enfant");
}

/**
 * « Changer de profil » ou « Arrêter pour aujourd'hui » : retour au choix du profil. La séance
 * en cours est fermée et part tout de suite à la mémoire (en arrière-plan, sans faire attendre).
 */
export async function leaveProfileAction(): Promise<void> {
  const { session } = await requireSession("/enfant");
  const db = getDb();
  if (session.activeChildId !== null) {
    const closed = await closeOpenSessions(db, session.activeChildId, new Date());
    const memory = childMemoryFor(db);
    if (memory !== null) {
      // Hindsight injoignable : le passage régulier reprendra ces séances.
      for (const id of closed) void memory.retainSession(id).catch(() => undefined);
    }
  }
  await setActiveChild(db, session.id, null);
  redirect("/");
}
