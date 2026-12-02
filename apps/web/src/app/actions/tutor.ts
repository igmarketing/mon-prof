"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { childIdSchema } from "@/lib/forms/child";
import { requireParent } from "@/server/auth/current";
import { getDb } from "@/server/db";
import { deleteExam, deleteSchoolNote, markAlertSeen } from "@/server/tutor/repository";

const itemIdSchema = z.uuid();

/** Le parent a lu l'alerte. */
export async function markAlertSeenAction(childId: string, alertId: string): Promise<void> {
  const child = childIdSchema.parse(childId);
  const path = `/parent/enfants/${child}/suivi`;
  await requireParent(path);
  await markAlertSeen(getDb(), child, itemIdSchema.parse(alertId));
  revalidatePath(path);
}

/** Le parent retire un examen (annulé, ou mal compris par le prof). */
export async function deleteExamAction(childId: string, examId: string): Promise<void> {
  const child = childIdSchema.parse(childId);
  const path = `/parent/enfants/${child}/suivi`;
  await requireParent(path);
  await deleteExam(getDb(), child, itemIdSchema.parse(examId));
  revalidatePath(path);
}

/** Le parent retire ce que le prof a noté de l'école (mal compris, ou plus vrai). */
export async function deleteSchoolNoteAction(childId: string, noteId: string): Promise<void> {
  const child = childIdSchema.parse(childId);
  const path = `/parent/enfants/${child}/suivi`;
  await requireParent(path);
  await deleteSchoolNote(getDb(), child, itemIdSchema.parse(noteId));
  revalidatePath(path);
}
