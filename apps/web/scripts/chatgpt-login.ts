/**
 * Connexion au forfait ChatGPT (« Sign in with ChatGPT »), à faire sur le laptop.
 *
 *   pnpm chatgpt:login              connexion (ou reconnexion) de cette machine
 *   pnpm chatgpt:login --fresh      nouvelle inscription (ignore l'identifiant client enregistré)
 *   pnpm chatgpt:login --out <fichier> --host-id <urn:uuid:...>
 *                                   identifiants destinés à une autre machine (le VPS),
 *                                   avec l'identifiant d'hôte de cette machine
 *
 * Les jetons ne sont jamais affichés.
 */
import { spawn } from "node:child_process";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { parseArgs } from "node:util";
import {
  AUTH_ISSUER,
  CALLBACK_HOST,
  CALLBACK_PATH,
  DEFAULT_CALLBACK_PORT,
  DYNAMIC_CLIENT_ID,
  PLAN_USAGE_SCOPE,
} from "../src/server/chatgpt/constants";
import {
  type Credentials,
  credentialsPath,
  getOrCreateHostId,
  loadCredentials,
  saveCredentials,
} from "../src/server/chatgpt/credentials";
import {
  buildAuthorizeUrl,
  createPkce,
  exchangeAuthorizationCode,
  parseScopes,
  randomUrlSafe,
  verifyIdToken,
} from "../src/server/chatgpt/oauth";
import { loadRootEnv } from "./load-env";

const TIMEOUT_MS = 5 * 60 * 1000;

interface CallbackResult {
  code: string;
  clientId: string | null;
}

function page(title: string, body: string): string {
  return `<!doctype html><html lang="fr-CA"><meta charset="utf-8"><title>${title}</title>
<body style="font-family:system-ui,sans-serif;background:#F7F5F0;color:#1F2933;display:grid;place-items:center;height:100vh;margin:0">
<main style="background:#fff;padding:2rem 2.5rem;border-radius:20px;max-width:32rem;text-align:center">
<h1 style="font-size:1.5rem">${title}</h1><p>${body}</p></main></body></html>`;
}

async function listen(server: http.Server, port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const onError = (error: NodeJS.ErrnoException) => {
      server.off("listening", onListening);
      reject(error);
    };
    const onListening = () => {
      server.off("error", onError);
      resolve((server.address() as AddressInfo).port);
    };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(port, CALLBACK_HOST);
  });
}

function openBrowser(url: string): void {
  const [command, args] =
    process.platform === "win32"
      ? ["rundll32", ["url.dll,FileProtocolHandler", url]]
      : process.platform === "darwin"
        ? ["open", [url]]
        : ["xdg-open", [url]];
  try {
    spawn(command, args, { detached: true, stdio: "ignore" }).unref();
  } catch {
    // L'adresse est aussi affichée dans le terminal.
  }
}

async function main(): Promise<void> {
  loadRootEnv();
  const { values } = parseArgs({
    options: {
      fresh: { type: "boolean", default: false },
      out: { type: "string" },
      "host-id": { type: "string" },
      "no-browser": { type: "boolean", default: false },
    },
  });

  const outPath =
    values.out !== undefined
      ? path.resolve(process.env.INIT_CWD ?? process.cwd(), values.out)
      : credentialsPath();
  const hostId = values["host-id"] ?? (await getOrCreateHostId());
  if (!/^urn:uuid:[0-9a-f-]{36}$/.test(hostId)) {
    throw new Error("--host-id doit avoir la forme urn:uuid:…");
  }

  const existing = values.fresh ? null : await loadCredentials(outPath);
  const isNewRegistration = existing === null;
  const clientId = existing?.client_id ?? DYNAMIC_CLIENT_ID;

  const pkce = createPkce();
  const state = randomUrlSafe(24);
  const nonce = randomUrlSafe(24);

  let resolveCallback: (result: CallbackResult) => void = () => undefined;
  let rejectCallback: (error: Error) => void = () => undefined;
  const callback = new Promise<CallbackResult>((resolve, reject) => {
    resolveCallback = resolve;
    rejectCallback = reject;
  });

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", `http://${CALLBACK_HOST}`);
    if (url.pathname !== CALLBACK_PATH) {
      res.writeHead(404).end();
      return;
    }
    const q = url.searchParams;
    if (q.get("state") !== state) {
      res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
      res.end(page("Connexion refusée", "La réponse ne correspond pas à cette tentative."));
      return;
    }
    const error = q.get("error");
    if (error !== null) {
      res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
      res.end(page("Connexion annulée", "Tu peux fermer cet onglet."));
      rejectCallback(new Error(`Connexion annulée (${error}).`));
      return;
    }
    const code = q.get("code");
    if (code === null) {
      res.writeHead(400).end();
      rejectCallback(new Error("Réponse sans code d'autorisation."));
      return;
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(page("Connexion réussie", "Mon Prof est connecté à ChatGPT. Tu peux fermer cet onglet."));
    resolveCallback({ code, clientId: q.get("client_id") });
  });

  let port: number;
  try {
    port = await listen(server, DEFAULT_CALLBACK_PORT);
  } catch {
    // Port occupé : seul le port peut varier, le reste de l'adresse est fixe.
    port = await listen(server, 0);
  }
  const redirectUri = `http://${CALLBACK_HOST}:${port}${CALLBACK_PATH}`;

  const authorizeUrl = buildAuthorizeUrl({
    clientId,
    isNewRegistration,
    hostId,
    redirectUri,
    state,
    nonce,
    codeChallenge: pkce.challenge,
    idTokenHint: existing?.id_token ?? null,
    loginHint: existing?.email ?? null,
  });

  console.log(
    isNewRegistration
      ? "Première inscription de Mon Prof auprès de ChatGPT."
      : `Reconnexion du compte ${existing.email ?? existing.subject}.`,
  );
  console.log("\nOuvre cette adresse dans ton navigateur si elle ne s'ouvre pas toute seule :\n");
  console.log(authorizeUrl.toString());
  console.log("\nEn attente de la connexion (5 minutes maximum)…");
  if (!values["no-browser"]) {
    openBrowser(authorizeUrl.toString());
  }

  const timer = setTimeout(
    () => rejectCallback(new Error("Délai dépassé : aucune connexion reçue.")),
    TIMEOUT_MS,
  );
  let result: CallbackResult;
  try {
    result = await callback;
  } finally {
    clearTimeout(timer);
    server.close();
  }

  // Identifiant client émis : obligatoire pour une nouvelle inscription ;
  // pour une reconnexion, il peut manquer mais ne doit jamais changer.
  let issuedClientId: string;
  if (isNewRegistration) {
    if (result.clientId === null || result.clientId === DYNAMIC_CLIENT_ID) {
      throw new Error("Inscription incomplète : aucun identifiant client émis.");
    }
    issuedClientId = result.clientId;
  } else {
    if (result.clientId !== null && result.clientId !== existing.client_id) {
      throw new Error("Reconnexion refusée : l'identifiant client a changé.");
    }
    issuedClientId = existing.client_id;
  }

  const tokens = await exchangeAuthorizationCode({
    clientId: issuedClientId,
    code: result.code,
    codeVerifier: pkce.verifier,
    redirectUri,
  });
  if (tokens.id_token === undefined) {
    throw new Error("Aucun jeton d'identité reçu.");
  }
  const identity = await verifyIdToken(tokens.id_token, { clientId: issuedClientId, nonce });
  if (existing !== null && identity.subject !== existing.subject) {
    throw new Error(
      "Ce n'est pas le même compte ChatGPT qu'avant. Utilise --fresh pour changer de compte.",
    );
  }

  const scopes = parseScopes(tokens.scope);
  if (!scopes.includes(PLAN_USAGE_SCOPE)) {
    throw new Error(
      `La permission « ${PLAN_USAGE_SCOPE} » n'a pas été accordée : le forfait ChatGPT ne peut pas être utilisé.`,
    );
  }

  const now = new Date();
  const credentials: Credentials = {
    version: 1,
    email: identity.email,
    issuer: AUTH_ISSUER,
    subject: identity.subject,
    client_id: issuedClientId,
    ext_agent_host_id: hostId,
    id_token: tokens.id_token,
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token ?? null,
    token_type: tokens.token_type ?? "Bearer",
    expires_in: tokens.expires_in ?? null,
    expires_at:
      tokens.expires_in !== undefined
        ? new Date(now.getTime() + tokens.expires_in * 1000).toISOString()
        : null,
    earliest_refresh_at: tokens.earliest_refresh_at ?? null,
    scopes,
    saved_at: now.toISOString(),
  };
  await saveCredentials(credentials, outPath);

  console.log("\nConnexion réussie.");
  console.log(`  Compte      : ${identity.email ?? "(courriel non fourni)"}`);
  console.log(`  Permissions : ${scopes.join(" ")}`);
  console.log(`  Renouvelable: ${credentials.refresh_token !== null ? "oui" : "non"}`);
  console.log(`  Fichier     : ${outPath}`);
  console.log("\nÉtape suivante : pnpm chatgpt:check");
}

main().catch((error: unknown) => {
  console.error(`\nÉchec : ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
