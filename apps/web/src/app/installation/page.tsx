import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Card, Loading, PageShell } from "@/components/ui";
import { isInstalled } from "@/server/auth/install";
import { getDb } from "@/server/db";
import { InstallForm } from "./install-form";

export const metadata: Metadata = { title: "Installation · Mon Prof" };

/** Premier lancement : création du compte administrateur (docs/comptes-securite.md). */
export default function InstallationPage() {
  return (
    <PageShell title="Bienvenue dans Mon Prof">
      <Card>
        <p className="mb-6 text-ink-soft">
          Crée le compte du parent. Il servira à ouvrir l&apos;app sur le laptop et à gérer les
          profils des enfants.
        </p>
        <Suspense fallback={<Loading />}>
          <InstallGate />
        </Suspense>
      </Card>
    </PageShell>
  );
}

async function InstallGate() {
  // Rendu à la requête : jamais d'accès à la base pendant `next build`.
  await connection();
  if (await isInstalled(getDb())) {
    redirect("/connexion");
  }
  return <InstallForm />;
}
