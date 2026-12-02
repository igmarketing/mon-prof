import type { Metadata } from "next";
import { Suspense } from "react";
import { createChildAction } from "@/app/actions/children";
import { Loading, PageShell } from "@/components/ui";
import { currentSchoolYear } from "@/lib/forms/child";
import { requireParent } from "@/server/auth/current";
import { ChildForm, type ChildFormValues } from "../child-form";

export const metadata: Metadata = { title: "Nouveau profil · Mon Prof" };

export default function NewChildPage() {
  return (
    <PageShell title="Nouveau profil" wide back={{ href: "/parent", label: "Espace parent" }}>
      <Suspense fallback={<Loading />}>
        <NewChild />
      </Suspense>
    </PageShell>
  );
}

async function NewChild() {
  await requireParent("/parent/enfants/nouveau");
  // Valeurs par défaut TDAH : séance de 20 minutes, pause bouge toutes les 8 minutes.
  const initial: ChildFormValues = {
    firstName: "",
    sex: "",
    birthDate: "",
    grade: "4",
    schoolYear: currentSchoolYear(new Date()),
    repeatedGrades: [],
    adhd: true,
    sessionMinutes: "20",
    breakEveryMinutes: "8",
    moveBreaks: true,
    helps: "",
    discourages: "",
    interests: "",
    tutorCharacter: "",
    hasPin: false,
    calmMode: false,
    voiceSpeed: "normal",
    textSize: "normal",
    wideLetterSpacing: false,
  };
  return <ChildForm mode="create" action={createChildAction} initial={initial} />;
}
