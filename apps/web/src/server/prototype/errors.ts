import { ChatGptApiError, ChatGptAuthRequiredError } from "../chatgpt/errors";

/** Message clair (pour le parent) à partir d'une erreur du modèle ou de la voix. */
export function describeError(error: unknown): { code: string; message: string } {
  if (error instanceof ChatGptAuthRequiredError) {
    return {
      code: `auth_${error.reason}`,
      message: "Connexion ChatGPT à refaire : voir la page « Connexion ChatGPT » de l'espace parent.",
    };
  }
  if (error instanceof ChatGptApiError) {
    switch (error.code) {
      case "subscription_sharing_usage_limit_exceeded":
        return {
          code: error.code,
          message:
            "Limite d'utilisation du forfait ChatGPT atteinte. Détails : chatgpt.com/settings/usage.",
        };
      case "subscription_sharing_usage_unavailable":
      case "subscription_sharing_user_unavailable":
        return {
          code: error.code,
          message: "ChatGPT est temporairement indisponible. Réessaie dans un instant.",
        };
      default:
        return { code: error.code, message: `Erreur du modèle : ${error.message}` };
    }
  }
  if (error instanceof Error && error.name === "AbortError") {
    return { code: "aborted", message: "Requête annulée." };
  }
  return {
    code: "internal_error",
    message: error instanceof Error ? error.message : "Erreur inconnue.",
  };
}
