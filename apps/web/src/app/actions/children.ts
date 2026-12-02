"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { childIdSchema, confirmsChildName, createChildSchema, updateChildSchema } from "@/lib/forms/child";
import { fieldErrorsOf, type FormState, formDataToObject } from "@/lib/forms/form-data";
import { requireParent } from "@/server/auth/current";
import { deleteChildEverywhere } from "@/server/children/delete";
import { createChild, getChild, updateChild } from "@/server/children/repository";
import { getDb } from "@/server/db";
import { childMemoryFor } from "@/server/memory/connect";

const ARRAY_FIELDS = ["repeatedGrades"] as const;

/** Valeurs renvoyées au formulaire après une erreur (jamais le NIP). */
function echo(raw: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(raw).filter(([key]) => key !== "pin"));
}

export async function createChildAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireParent("/parent/enfants/nouveau");
  const raw = formDataToObject(formData, { arrays: ARRAY_FIELDS });
  const parsed = createChildSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      status: "error",
      message: "Il manque des informations ou certaines sont invalides.",
      fieldErrors: fieldErrorsOf(parsed.error),
      values: echo(raw),
    };
  }
  await createChild(getDb(), parsed.data);
  redirect("/parent?profil=cree");
}

export async function updateChildAction(
  childId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const id = childIdSchema.parse(childId);
  await requireParent(`/parent/enfants/${id}`);
  const raw = formDataToObject(formData, { arrays: ARRAY_FIELDS });
  const parsed = updateChildSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      status: "error",
      message: "Il manque des informations ou certaines sont invalides.",
      fieldErrors: fieldErrorsOf(parsed.error),
      values: echo(raw),
    };
  }
  if (!(await updateChild(getDb(), id, parsed.data))) {
    return { status: "error", message: "Ce profil n'existe plus." };
  }
  redirect("/parent?profil=modifie");
}

/**
 * Supprime le profil et tout ce qui y est lié : séances, exercices, maîtrise, examens, notes,
 * alertes et la mémoire du prof (Hindsight). Définitif. Le parent confirme avec le prénom.
 */
export async function deleteChildAction(
  childId: string,
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const id = childIdSchema.parse(childId);
  await requireParent(`/parent/enfants/${id}`);
  const db = getDb();
  const child = await getChild(db, id);
  if (child === null) {
    return { status: "error", message: "Ce profil n'existe plus." };
  }
  const typed = formData.get("confirmation");
  if (!confirmsChildName(typed, child.firstName)) {
    return {
      status: "error",
      message: `Pour confirmer, écris le prénom « ${child.firstName} ».`,
      fieldErrors: { confirmation: ["Le prénom ne correspond pas."] },
      values: { confirmation: typeof typed === "string" ? typed : "" },
    };
  }
  const result = await deleteChildEverywhere(db, id, childMemoryFor(db));
  if (result.status === "memoire_injoignable") {
    return {
      status: "error",
      message:
        "La mémoire du prof (Hindsight) ne répond pas : rien n'a été supprimé. Vérifie qu'elle roule, puis réessaie.",
      values: { confirmation: typed },
    };
  }
  if (result.status === "introuvable") {
    return { status: "error", message: "Ce profil n'existe plus." };
  }
  revalidatePath("/", "layout");
  redirect("/parent?profil=supprime");
}
