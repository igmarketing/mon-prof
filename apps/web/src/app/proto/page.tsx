import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "@/components/ui";
import { requireSession } from "@/server/auth/current";
import { getChild, listChildren } from "@/server/children/repository";
import { getDb } from "@/server/db";
import { PrototypeClient } from "./prototype-client";

export const metadata: Metadata = {
  title: "Prototype · Mon Prof",
};

/**
 * Prototype : réservé aux sessions connectées (il utilise le forfait et Azure).
 * Avec un profil d'enfant, c'est le vrai prof (phase 4) ; sans profil, le test de voix de la phase 1.
 */
export default function PrototypePage() {
  return (
    <Suspense fallback={<Loading />}>
      <PrototypeGate />
    </Suspense>
  );
}

async function PrototypeGate() {
  await requireSession("/proto");
  const db = getDb();
  const profiles = await Promise.all(
    (await listChildren(db)).map(async ({ id, firstName, tutorName, tutorAvatar, tutorCharacter }) => ({
      id,
      firstName,
      tutorName,
      tutorAvatar,
      tutorCharacter,
      // Mode calme : les visuels apparaissent sans mouvement.
      calmMode: (await getChild(db, id))?.preferences.calmMode ?? false,
    })),
  );
  return <PrototypeClient profiles={profiles} />;
}
