import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Card, Loading, PageShell } from "@/components/ui";
import { safeReturnPath } from "@/lib/forms/auth";
import { getCurrentSession } from "@/server/auth/current";
import { isInstalled } from "@/server/auth/install";
import { getDb } from "@/server/db";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Connexion · Mon Prof" };

export default function ConnexionPage({ searchParams }: PageProps<"/connexion">) {
  return (
    <PageShell title="Connexion">
      <Card>
        <Suspense fallback={<Loading />}>
          <LoginGate searchParams={searchParams} />
        </Suspense>
      </Card>
    </PageShell>
  );
}

async function LoginGate({ searchParams }: Pick<PageProps<"/connexion">, "searchParams">) {
  // Rendu à la requête : jamais d'accès à la base pendant `next build`.
  await connection();
  if (!(await isInstalled(getDb()))) {
    redirect("/installation");
  }
  const returnTo = safeReturnPath((await searchParams).suite, "/");
  if ((await getCurrentSession()) !== null) {
    redirect(returnTo);
  }
  return <LoginForm returnTo={returnTo} />;
}
