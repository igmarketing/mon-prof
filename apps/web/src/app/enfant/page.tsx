import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Loading } from "@/components/ui";
import { requireSession } from "@/server/auth/current";
import { getChild } from "@/server/children/repository";
import { getDb } from "@/server/db";
import { SessionScreen } from "./session-screen";

export const metadata: Metadata = { title: "Ma séance · Mon Prof" };

/**
 * Écran de séance de l'enfant (phase 4, étape 7) : après le choix du profil, l'enfant retrouve
 * son prof. Seuls le prénom, le nom et le personnage du prof et le mode calme vont au navigateur.
 */
export default function ChildSessionPage() {
  return (
    <Suspense
      fallback={
        <main className="grid min-h-screen place-items-center bg-bg">
          <Loading />
        </main>
      }
    >
      <ChildSession />
    </Suspense>
  );
}

async function ChildSession() {
  const { session } = await requireSession("/enfant");
  if (session.activeChildId === null) {
    redirect("/");
  }
  const child = await getChild(getDb(), session.activeChildId);
  if (child === null) {
    redirect("/");
  }
  return (
    <SessionScreen
      profile={{
        id: child.id,
        firstName: child.firstName,
        tutorName: child.tutorName,
        tutorAvatar: child.tutorAvatar,
        tutorCharacter: child.tutorCharacter,
        calmMode: child.preferences.calmMode,
      }}
    />
  );
}
