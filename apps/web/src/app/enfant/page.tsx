import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { leaveProfileAction } from "@/app/actions/profiles";
import { Loading } from "@/components/ui";
import { requireSession } from "@/server/auth/current";
import { getChild } from "@/server/children/repository";
import { getDb } from "@/server/db";

export const metadata: Metadata = { title: "Mon Prof" };

/**
 * Accueil de l'enfant. Pour l'instant, un simple écran d'attente : les séances avec le prof
 * arrivent à la phase 4. Textes courts, chaleureux, sans accord à faire.
 */
export default function ChildHomePage() {
  return (
    <main className="grid min-h-screen place-items-center bg-bg px-4 text-ink">
      <Suspense fallback={<Loading />}>
        <ChildHome />
      </Suspense>
    </main>
  );
}

async function ChildHome() {
  const { session } = await requireSession("/enfant");
  if (session.activeChildId === null) {
    redirect("/");
  }
  const child = await getChild(getDb(), session.activeChildId);
  if (child === null) {
    redirect("/");
  }
  return (
    <div className="max-w-xl rounded-3xl bg-surface p-10 text-center shadow-sm">
      <p aria-hidden="true" className="mb-4 text-7xl">
        {child.tutorAvatar === "femme" ? "👩‍🏫" : "👨‍🏫"}
      </p>
      <h1 className="mb-4 text-3xl font-semibold">Salut {child.firstName} !</h1>
      <p className="mb-2 text-xl">{child.tutorName} prépare ta première séance.</p>
      <p className="mb-10 text-xl">On va bientôt travailler ensemble.</p>
      <form action={leaveProfileAction}>
        <button type="submit" className="rounded-full border border-ink-soft/40 px-6 py-3 font-medium">
          Changer de profil
        </button>
      </form>
    </div>
  );
}
