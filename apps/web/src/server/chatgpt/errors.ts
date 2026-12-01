/** Erreur du serveur d'authentification d'OpenAI (code, renouvellement, révocation). */
export class OAuthError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "OAuthError";
  }
}

export type AuthRequiredReason =
  | "not_signed_in"
  | "missing_plan_scope"
  | "refresh_rejected";

/** Il faut refaire la connexion ChatGPT (bannière « Reconnecter ChatGPT » côté parent). */
export class ChatGptAuthRequiredError extends Error {
  constructor(
    readonly reason: AuthRequiredReason,
    message: string,
  ) {
    super(message);
    this.name = "ChatGptAuthRequiredError";
  }
}

/** Erreur renvoyée par l'API (avant ou pendant le flux). */
export class ChatGptApiError extends Error {
  constructor(
    readonly status: number | null,
    readonly code: string,
    message: string,
    readonly param: string | null = null,
  ) {
    super(message);
    this.name = "ChatGptApiError";
  }
}

/**
 * Extrait un code et un message d'un corps d'erreur, quelle que soit sa forme :
 * `{ error: "code" }`, `{ error: { code, message } }` ou `{ detail: "..." }`.
 */
export function parseErrorBody(body: unknown): {
  code: string;
  message: string;
  param: string | null;
} {
  if (typeof body !== "object" || body === null) {
    return { code: "unknown_error", message: String(body ?? ""), param: null };
  }
  const record = body as Record<string, unknown>;
  const error = record.error;
  if (typeof error === "string") {
    const description = record.error_description;
    return {
      code: error,
      message: typeof description === "string" ? description : error,
      param: null,
    };
  }
  if (typeof error === "object" && error !== null) {
    const e = error as Record<string, unknown>;
    const code =
      typeof e.code === "string"
        ? e.code
        : typeof e.type === "string"
          ? e.type
          : "unknown_error";
    return {
      code,
      message: typeof e.message === "string" ? e.message : code,
      param: typeof e.param === "string" ? e.param : null,
    };
  }
  if (typeof record.detail === "string") {
    return { code: "unknown_error", message: record.detail, param: null };
  }
  return { code: "unknown_error", message: JSON.stringify(body), param: null };
}

export async function readErrorBody(response: Response): Promise<unknown> {
  const text = await response.text();
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return { detail: text.slice(0, 500) };
  }
}
