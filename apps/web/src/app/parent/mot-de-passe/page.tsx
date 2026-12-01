import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, Loading, PageShell } from "@/components/ui";
import { PASSWORD_CHANGE_PATH, requireSession } from "@/server/auth/current";
import { PasswordForm } from "./password-form";

export const metadata: Metadata = { title: "Mot de passe · Mon Prof" };

export default function PasswordPage() {
  return (
    <PageShell title="Changer le mot de passe" back={{ href: "/parent", label: "Espace parent" }}>
      <Card>
        <Suspense fallback={<Loading />}>
          <PasswordScreen />
        </Suspense>
      </Card>
    </PageShell>
  );
}

async function PasswordScreen() {
  // Le mot de passe actuel est redemandé dans le formulaire : pas besoin du mode parent.
  const { user } = await requireSession(PASSWORD_CHANGE_PATH);
  return (
    <>
      {user.mustChangePassword && (
        <p role="status" className="mb-6 rounded-xl bg-almost/10 p-3 text-almost-ink">
          Ton mot de passe a été réinitialisé. Choisis-en un nouveau pour continuer.
        </p>
      )}
      <PasswordForm temporary={user.mustChangePassword} />
    </>
  );
}
