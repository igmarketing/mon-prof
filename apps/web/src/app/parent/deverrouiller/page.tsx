import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Card, Loading, PageShell } from "@/components/ui";
import { safeReturnPath } from "@/lib/forms/auth";
import { requireSession } from "@/server/auth/current";
import { isParentModeActive } from "@/server/auth/policy";
import { UnlockForm } from "./unlock-form";

export const metadata: Metadata = { title: "Espace parent · Mon Prof" };

/**
 * Mode parent protégé : le mot de passe est redemandé si la dernière saisie
 * date de plus de 10 minutes. Un enfant n'a donc pas accès à l'espace parent.
 */
export default function UnlockPage({ searchParams }: PageProps<"/parent/deverrouiller">) {
  return (
    <PageShell title="Espace parent" back={{ href: "/", label: "Retour aux profils" }}>
      <Card>
        <p className="mb-6 text-ink-soft">Pour continuer, entre le mot de passe du parent.</p>
        <Suspense fallback={<Loading />}>
          <UnlockGate searchParams={searchParams} />
        </Suspense>
      </Card>
    </PageShell>
  );
}

async function UnlockGate({ searchParams }: Pick<PageProps<"/parent/deverrouiller">, "searchParams">) {
  const requested = safeReturnPath((await searchParams).suite, "/parent");
  const returnTo = requested.startsWith("/parent") ? requested : "/parent";
  const { session } = await requireSession(`/parent/deverrouiller?suite=${encodeURIComponent(returnTo)}`);
  if (isParentModeActive(session.parentVerifiedAt, new Date())) {
    redirect(returnTo);
  }
  return <UnlockForm returnTo={returnTo} />;
}
