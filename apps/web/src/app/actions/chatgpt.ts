"use server";

import type { FormState } from "@/lib/forms/form-data";
import { requireParent } from "@/server/auth/current";
import { getOrCreateHostId } from "@/server/chatgpt/credentials";
import { getModels } from "@/server/chatgpt/models-cache";
import {
  checkUploadedCredentials,
  installCredentials,
  MAX_CREDENTIALS_BYTES,
} from "@/server/chatgpt/upload";
import { describeError } from "@/server/prototype/errors";

/**
 * Connexion ChatGPT du VPS : le parent téléverse le fichier d'identifiants créé sur le laptop.
 * Les jetons ne passent jamais par la base ni par les journaux.
 */
export async function uploadChatGptCredentialsAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireParent("/parent/chatgpt");
  const file = formData.get("credentials");
  if (!(file instanceof File) || file.size === 0) {
    return { status: "error", message: "Choisis le fichier d'identifiants." };
  }
  if (file.size > MAX_CREDENTIALS_BYTES) {
    return { status: "error", message: "Ce fichier est trop gros pour être un fichier d'identifiants." };
  }
  const checked = checkUploadedCredentials(await file.text(), await getOrCreateHostId());
  if (!checked.ok) {
    return { status: "error", message: checked.message };
  }
  await installCredentials(checked.credentials);
  try {
    const models = await getModels({ refresh: true });
    return {
      status: "success",
      message: `Connexion ChatGPT installée : ${models.length} modèles offerts. Supprime maintenant le fichier du laptop.`,
    };
  } catch (error) {
    return {
      status: "error",
      message: `Fichier installé, mais l'essai a échoué : ${describeError(error).message}`,
    };
  }
}
