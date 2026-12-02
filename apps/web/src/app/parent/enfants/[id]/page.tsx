import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { updateChildAction } from "@/app/actions/children";
import { Loading, PageShell } from "@/components/ui";
import { ageOn, childIdSchema, currentSchoolYear } from "@/lib/forms/child";
import { requireParent } from "@/server/auth/current";
import { getChild } from "@/server/children/repository";
import { getDb } from "@/server/db";
import { ChildForm, type ChildFormValues } from "../child-form";
import { DeleteChildForm } from "./delete-child-form";

export const metadata: Metadata = { title: "Profil · Mon Prof" };

export default function EditChildPage({ params }: PageProps<"/parent/enfants/[id]">) {
  return (
    <PageShell title="Modifier le profil" wide back={{ href: "/parent", label: "Espace parent" }}>
      <Suspense fallback={<Loading />}>
        <EditChild params={params} />
      </Suspense>
    </PageShell>
  );
}

async function EditChild({ params }: Pick<PageProps<"/parent/enfants/[id]">, "params">) {
  const { id } = await params;
  const parsed = childIdSchema.safeParse(id);
  if (!parsed.success) {
    notFound();
  }
  await requireParent(`/parent/enfants/${parsed.data}`);
  const child = await getChild(getDb(), parsed.data);
  if (child === null) {
    notFound();
  }
  const initial: ChildFormValues = {
    firstName: child.firstName,
    sex: child.sex,
    birthDate: child.birthDate,
    grade: String(child.schoolYear?.grade ?? 4),
    schoolYear: child.schoolYear?.label ?? currentSchoolYear(new Date()),
    repeatedGrades: child.repeatedGrades,
    adhd: child.adhd,
    sessionMinutes: String(child.sessionMinutes),
    breakEveryMinutes: String(child.breakEveryMinutes),
    moveBreaks: child.moveBreaks,
    helps: child.helps ?? "",
    discourages: child.discourages ?? "",
    interests: child.interests ?? "",
    tutorCharacter: child.tutorCharacter,
    hasPin: child.hasPin,
    calmMode: child.preferences.calmMode,
    voiceSpeed: child.preferences.voiceSpeed,
    textSize: child.preferences.textSize,
    wideLetterSpacing: child.preferences.wideLetterSpacing,
  };
  return (
    <>
      <p className="mb-6 text-ink-soft">
        {child.firstName}, {ageOn(child.birthDate, new Date())} ans
        {child.schoolYear !== null && ` · ${child.schoolYear.grade}e année (${child.schoolYear.label})`}
      </p>
      <ChildForm mode="edit" action={updateChildAction.bind(null, child.id)} initial={initial} />
      <DeleteChildForm childId={child.id} firstName={child.firstName} girl={child.sex === "female"} />
    </>
  );
}
