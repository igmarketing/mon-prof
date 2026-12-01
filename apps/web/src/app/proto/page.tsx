import type { Metadata } from "next";
import { Suspense } from "react";
import { Loading } from "@/components/ui";
import { requireSession } from "@/server/auth/current";
import { PrototypeClient } from "./prototype-client";

export const metadata: Metadata = {
  title: "Prototype · Mon Prof",
};

/** Prototype de la phase 1 : réservé aux sessions connectées (il utilise le forfait et Azure). */
export default function PrototypePage() {
  return (
    <Suspense fallback={<Loading />}>
      <PrototypeGate />
    </Suspense>
  );
}

async function PrototypeGate() {
  await requireSession("/proto");
  return <PrototypeClient />;
}
