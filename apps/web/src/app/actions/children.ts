"use server";

import { redirect } from "next/navigation";
import { childIdSchema, createChildSchema, updateChildSchema } from "@/lib/forms/child";
import { fieldErrorsOf, type FormState, formDataToObject } from "@/lib/forms/form-data";
import { requireParent } from "@/server/auth/current";
import { createChild, updateChild } from "@/server/children/repository";
import { getDb } from "@/server/db";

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
