import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "@/components/ui";
import { requireSession } from "@/server/auth/current";
import { listChildren } from "@/server/children/repository";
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
  const profiles = (await listChildren(getDb())).map(({ id, firstName, tutorName, tutorAvatar }) => ({
    id,
    firstName,
    tutorName,
    tutorAvatar,
  }));
  return <PrototypeClient profiles={profiles} />;
}
