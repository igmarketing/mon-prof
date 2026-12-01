import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, Loading, PageShell } from "@/components/ui";
import { requireParent } from "@/server/auth/current";
import { PLAN_USAGE_SCOPE } from "@/server/chatgpt/constants";
import { getOrCreateHostId, loadCredentials } from "@/server/chatgpt/credentials";
import { UploadForm } from "./upload-form";

export const metadata: Metadata = { title: "Connexion ChatGPT · Mon Prof" };

/**
 * Connexion ChatGPT de cet hôte (docs/deploiement.md, étape 4). La connexion OAuth revient vers
 * 127.0.0.1 : elle se fait sur le laptop, pour l'identifiant d'hôte affiché ici, puis le fichier
 * est téléversé.
 */
export default function ChatGptPage() {
  return (
    <PageShell title="Connexion ChatGPT" wide back={{ href: "/parent", label: "Espace parent" }}>
      <Suspense fallback={<Loading />}>
        <ChatGptStatus />
      </Suspense>
    </PageShell>
  );
}

async function ChatGptStatus() {
  await requireParent("/parent/chatgpt");
  const hostId = await getOrCreateHostId();
  let status: string;
  try {
    const credentials = await loadCredentials();
    if (credentials === null || credentials.refresh_token === null) {
      status = "Pas connecté.";
    } else if (!credentials.scopes.includes(PLAN_USAGE_SCOPE)) {
      status = `Connecté, mais sans la permission « ${PLAN_USAGE_SCOPE} » : refais la connexion.`;
    } else {
      status = `Connecté${credentials.email ? ` (${credentials.email})` : ""}, fichier enregistré le ${new Date(
        credentials.saved_at,
      ).toLocaleString("fr-CA", { timeZone: "America/Toronto" })}.`;
    }
  } catch {
    status = "Fichier d'identifiants illisible : refais la connexion.";
  }

  return (
    <div className="space-y-6">
      <Card>
        <h2 className="mb-2 text-xl font-semibold">État</h2>
        <p>{status}</p>
      </Card>
      <Card>
        <h2 className="mb-4 text-xl font-semibold">Connecter cet hôte</h2>
        <ol className="mb-6 list-decimal space-y-3 pl-6">
          <li>
            Identifiant de cet hôte (ne jamais le réutiliser ailleurs) :
            <code className="mt-1 block break-all rounded bg-bg p-2">{hostId}</code>
          </li>
          <li>
            Sur le laptop, dans le dépôt :
            <code className="mt-1 block break-all rounded bg-bg p-2">
              pnpm chatgpt:login --fresh --out vps-credentials.json --host-id {hostId}
            </code>
            Pour reconnecter plus tard, refais la commande sans <code>--fresh</code>, à partir du
            même fichier.
          </li>
          <li>Téléverse ici le fichier créé, puis supprime-le du laptop.</li>
        </ol>
        <UploadForm />
      </Card>
    </div>
  );
}
